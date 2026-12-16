/**
 * MAIN CONTROLLER — UPSC Prelims GS Notes Vault
 * Connects Storage, Markdown, Export, and modular UI components.
 */
(function () {
  'use strict';

  const {
    Storage,
    Markdown,
    Export,
    SubjectSidebar,
    SearchBar,
    TagInput,
    NoteList,
    NoteEditor
  } = window.NotesModules;

  const state = {
    notes: [],
    subjects: [],
    subjectsUpdatedAt: 0,
    deletedIds: [],
    dirtyIds: new Set(),

    viewMode: 'all', // 'all' | 'pinned' | 'revise' | 'mistake'
    selectedSubject: '',
    selectedSubSubject: '',
    expandedSubjects: {},

    filtersOpen: false,
    filters: {
      query: '',
      subjectOverride: '',
      tags: [],
      tagMode: 'AND',
      source: '',
      dateFrom: '',
      dateTo: '',
      sortBy: 'updatedDesc'
    },

    listLimit: NoteList.PAGE_SIZE,
    activeNoteId: null,
    editorMode: 'split', // 'edit' | 'split' | 'preview'
    saveStatus: 'saved',
    syncMode: 'local-only',
    syncing: false,
    theme: 'light',
    activeModal: null // 'subjects' | 'tags' | 'backup' | null
  };

  let localSaveTimer = null;
  let cloudSyncTimer = null;
  let lightRefreshTimer = null;

  function el(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    const t = el('ntToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('nt-show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('nt-show'), 2600);
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    const root = el('ntRoot');
    const btn = el('ntThemeToggleBtn');
    if (root) root.classList.toggle('nt-dark', state.theme === 'dark');
    if (btn) btn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
    Storage.saveTheme(state.theme);
  }

  function updateSyncIndicator(syncing, modeLabel) {
    state.syncing = syncing;
    if (modeLabel) state.syncMode = modeLabel;
    const dot = el('ntSyncDot');
    const lbl = el('ntSyncLabel');
    if (dot) dot.classList.toggle('nt-syncing', !!syncing);
    if (lbl) {
      if (syncing) {
        lbl.textContent = 'Syncing...';
      } else if (state.syncMode === 'supabase') {
        lbl.textContent = 'Cloud Synced';
      } else if (state.syncMode === 'local-file') {
        lbl.textContent = 'Local File Synced';
      } else {
        lbl.textContent = 'Local Backup Mode';
      }
    }
  }

  function updateSaveBadge(status) {
    state.saveStatus = status;
    const badge = el('ntSaveStatusBadge');
    if (!badge) return;
    badge.className = `nt-save-badge nt-save-${status}`;
    badge.textContent = status === 'saving' ? 'Saving...' : '✓ Saved';
  }

  function closeDrawer() {
    const sb = el('ntSidebarPane');
    const bd = el('ntDrawerBackdrop');
    if (sb) sb.classList.remove('nt-drawer-open');
    if (bd) bd.classList.remove('nt-open');
  }

  function openDrawer() {
    const sb = el('ntSidebarPane');
    const bd = el('ntDrawerBackdrop');
    if (sb) sb.classList.add('nt-drawer-open');
    if (bd) bd.classList.add('nt-open');
  }

  function setMobileEditing(isEditing) {
    const ws = el('ntWorkspace');
    if (ws) ws.classList.toggle('nt-mobile-editing', !!isEditing);
  }

  function getFilteredNotes() {
    const f = state.filters;
    const qTokens = f.query
      ? f.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
      : [];
    const effSubject = f.subjectOverride || state.selectedSubject;
    const effSubSubject = f.subjectOverride ? '' : state.selectedSubSubject;
    const fromMs = f.dateFrom ? new Date(f.dateFrom + 'T00:00:00').getTime() : 0;
    const toMs = f.dateTo ? new Date(f.dateTo + 'T23:59:59.999').getTime() : 0;

    const list = state.notes.filter((n) => {
      if (!effSubject) {
        if (state.viewMode === 'pinned' && !n.pinned) return false;
        if (state.viewMode === 'revise' && !n.reviseLater) return false;
        if (state.viewMode === 'mistake' && !n.mistake) return false;
      } else {
        if (n.subject !== effSubject) return false;
        if (effSubSubject && n.subSubject !== effSubSubject) return false;
      }

      if (f.source && n.source !== f.source) return false;

      if (f.tags.length > 0) {
        const nTagsLower = (n.tags || []).map((t) => t.toLowerCase());
        if (f.tagMode === 'AND') {
          const allMatch = f.tags.every((t) => nTagsLower.includes(t.toLowerCase()));
          if (!allMatch) return false;
        } else {
          const anyMatch = f.tags.some((t) => nTagsLower.includes(t.toLowerCase()));
          if (!anyMatch) return false;
        }
      }

      if (fromMs || toMs) {
        const noteMs = new Date(n.updatedAt || n.createdAt).getTime();
        if (fromMs && noteMs < fromMs) return false;
        if (toMs && noteMs > toMs) return false;
      }

      if (qTokens.length > 0) {
        const haystack = `${n.title || ''}\n${n.content || ''}\n${(n.tags || []).join(' ')}\n${n.source || ''}`.toLowerCase();
        for (let i = 0; i < qTokens.length; i++) {
          if (!haystack.includes(qTokens[i])) return false;
        }
      }

      return true;
    });

    list.sort((a, b) => {
      // Keep pinned notes prioritized when browsing normally unless sorting A-Z
      if (f.sortBy !== 'titleAsc' && a.pinned !== b.pinned) {
        return a.pinned ? -1 : 1;
      }
      if (f.sortBy === 'titleAsc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      if (f.sortBy === 'createdDesc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return list;
  }

  function schedulePersist(immediate = false) {
    updateSaveBadge('saving');
    clearTimeout(localSaveTimer);
    clearTimeout(cloudSyncTimer);

    const doLocalSave = () => {
      const ok = Storage.saveLocalNotes(state.notes);
      Storage.saveLocalDeletedIds(state.deletedIds);
      if (!ok) showToast('⚠️ Browser storage full — export JSON backup!');
      updateSaveBadge('saved');
    };

    if (immediate) {
      doLocalSave();
      syncWithCloud(true);
    } else {
      localSaveTimer = setTimeout(doLocalSave, 250);
      cloudSyncTimer = setTimeout(() => syncWithCloud(false), 1200);
    }
  }

  async function syncWithCloud(isPush) {
    const dirtyNotes = state.notes.filter((n) => state.dirtyIds.has(n.id));
    if (isPush && dirtyNotes.length === 0 && state.deletedIds.length === 0 && !state.subjectsDirty) {
      return;
    }

    try {
      updateSyncIndicator(true);
      const userKey = Storage.getUserKey();
      let res;
      if (isPush || dirtyNotes.length > 0 || state.subjectsDirty) {
        res = await Storage.pushToCloud({
          userKey,
          notes: dirtyNotes,
          subjects: state.subjects,
          subjectsUpdatedAt: state.subjectsUpdatedAt,
          deletedIds: state.deletedIds
        });
        dirtyNotes.forEach((n) => state.dirtyIds.delete(n.id));
        state.subjectsDirty = false;
      } else {
        res = await Storage.pullFromCloud(userKey);
      }

      if (res && res.ok) {
        updateSyncIndicator(false, res.mode || 'local-only');
        if (res.configured) {
          if (Array.isArray(res.deletedIds)) {
            state.deletedIds = Array.from(new Set([...state.deletedIds, ...res.deletedIds]));
            Storage.saveLocalDeletedIds(state.deletedIds);
          }
          if (Array.isArray(res.notes)) {
            const merged = Storage.mergeNotes(state.notes, res.notes, state.deletedIds);
            if (JSON.stringify(merged) !== JSON.stringify(state.notes)) {
              state.notes = merged;
              Storage.saveLocalNotes(state.notes);
              renderAll({ skipEditorIfTyping: true });
            }
          }
          if (Array.isArray(res.subjects) && res.subjects.length > 0 && (res.subjectsUpdatedAt || 0) > state.subjectsUpdatedAt) {
            state.subjects = res.subjects;
            state.subjectsUpdatedAt = res.subjectsUpdatedAt;
            Storage.saveLocalSubjects(state.subjects, state.subjectsUpdatedAt);
            renderSidebar();
          }
        }
      } else {
        updateSyncIndicator(false, 'local-only');
      }
    } catch (e) {
      updateSyncIndicator(false, 'local-only');
    }
  }

  function createNewNote() {
    const defaultSubject =
      state.filters.subjectOverride ||
      state.selectedSubject ||
      (state.subjects[0] ? state.subjects[0].name : 'History');
    const defaultSub = state.filters.subjectOverride ? '' : state.selectedSubSubject || '';
    const now = new Date().toISOString();

    const newNote = Storage.normalizeNote({
      id: Storage.generateId('nt'),
      title: '',
      content: '',
      subject: defaultSubject,
      subSubject: defaultSub,
      tags: [...state.filters.tags],
      source: state.filters.source || '',
      pinned: state.viewMode === 'pinned',
      reviseLater: state.viewMode === 'revise',
      mistake: state.viewMode === 'mistake',
      createdAt: now,
      updatedAt: now
    });

    state.notes.unshift(newNote);
    state.dirtyIds.add(newNote.id);
    state.activeNoteId = newNote.id;
    schedulePersist(true);
    renderAll();
    setMobileEditing(true);

    setTimeout(() => {
      const titleInput = el('ntEditorTitleInput');
      if (titleInput) titleInput.focus();
    }, 30);
  }

  function updateNote(id, patch, opts = {}) {
    const idx = state.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;

    const updated = {
      ...state.notes[idx],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    state.notes[idx] = updated;
    state.dirtyIds.add(id);
    schedulePersist(false);

    if (opts.skipFullReRender) {
      clearTimeout(lightRefreshTimer);
      lightRefreshTimer = setTimeout(() => {
        renderSidebar();
        renderNoteList();
      }, 320);
    } else {
      renderAll();
    }
  }

  function deleteNote(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    if (!confirm(`Delete note "${note.title || 'Untitled Note'}"?`)) return;

    state.notes = state.notes.filter((n) => n.id !== id);
    state.dirtyIds.delete(id);
    if (!state.deletedIds.includes(id)) state.deletedIds.push(id);

    if (state.activeNoteId === id) {
      const remaining = getFilteredNotes();
      state.activeNoteId = remaining[0] ? remaining[0].id : null;
      if (!state.activeNoteId) setMobileEditing(false);
    }

    schedulePersist(true);
    renderAll();
    showToast('Note deleted');
  }

  function toggleFlag(id, flagKey) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    updateNote(id, { [flagKey]: !note[flagKey] });
  }

  // ─── RENDERING ─────────────────────────────────────────────

  function renderSidebar() {
    SubjectSidebar.render(el('ntSidebarPane'), state, {
      onSelectSmartView: (viewId) => {
        state.viewMode = viewId;
        state.selectedSubject = '';
        state.selectedSubSubject = '';
        state.filters.subjectOverride = '';
        state.listLimit = NoteList.PAGE_SIZE;
        closeDrawer();
        setMobileEditing(false);
        renderAll();
      },
      onSelectSubject: (subjectName, subSubjectName) => {
        state.selectedSubject = subjectName;
        state.selectedSubSubject = subSubjectName || '';
        state.filters.subjectOverride = '';
        state.listLimit = NoteList.PAGE_SIZE;
        closeDrawer();
        setMobileEditing(false);
        renderAll();
      },
      onToggleExpand: (subId) => {
        const cur = state.expandedSubjects[subId];
        state.expandedSubjects[subId] = cur === undefined ? false : !cur;
        renderSidebar();
      },
      onOpenSubjectManager: () => openModal('subjects'),
      onOpenTagManager: () => openModal('tags'),
      onOpenBackupModal: () => openModal('backup')
    });
  }

  function getSearchCallbacks() {
    return {
      onQueryChange: (q) => {
        state.filters.query = q;
        state.listLimit = NoteList.PAGE_SIZE;
        renderNoteList();
      },
      onToggleFiltersPanel: () => {
        state.filtersOpen = !state.filtersOpen;
        renderSearchBar();
      },
      onFilterChange: (patch) => {
        Object.assign(state.filters, patch);
        state.listLimit = NoteList.PAGE_SIZE;
        renderSearchBar();
        renderNoteList();
      },
      onAddTagFilter: (tag) => {
        if (!state.filters.tags.includes(tag)) {
          state.filters.tags.push(tag);
          state.filtersOpen = true;
          state.listLimit = NoteList.PAGE_SIZE;
          renderSearchBar();
          renderNoteList();
        }
      },
      onRemoveTagFilter: (tag) => {
        state.filters.tags = state.filters.tags.filter((t) => t !== tag);
        state.listLimit = NoteList.PAGE_SIZE;
        renderSearchBar();
        renderNoteList();
      },
      onResetFilters: () => {
        state.filters = {
          query: '',
          subjectOverride: '',
          tags: [],
          tagMode: 'AND',
          source: '',
          dateFrom: '',
          dateTo: '',
          sortBy: 'updatedDesc'
        };
        state.listLimit = NoteList.PAGE_SIZE;
        renderSearchBar();
        renderNoteList();
      }
    };
  }

  function renderSearchBar() {
    SearchBar.sync(el('ntSearchMount'), state, getSearchCallbacks());
  }

  function renderNoteList() {
    const filtered = getFilteredNotes();
    NoteList.render(el('ntListMount'), state, filtered, {
      onSelectNote: (id) => {
        state.activeNoteId = id;
        renderNoteList();
        renderEditor();
        setMobileEditing(true);
      },
      onToggleFlag: toggleFlag,
      onClickTag: (tag) => {
        if (!state.filters.tags.includes(tag)) {
          state.filters.tags.push(tag);
        } else {
          state.filters.tags = state.filters.tags.filter((t) => t !== tag);
        }
        state.filtersOpen = true;
        state.listLimit = NoteList.PAGE_SIZE;
        renderSearchBar();
        renderNoteList();
      },
      onLoadMore: () => {
        state.listLimit += NoteList.PAGE_SIZE;
        renderNoteList();
      },
      onCreateNote: createNewNote,
      onResetFilters: () => getSearchCallbacks().onResetFilters(),
      onExportView: async (fmt, label) => {
        if (filtered.length === 0) return;
        if (fmt === 'md') {
          Export.exportNotesAsMarkdown(filtered, label);
          showToast(`Exported ${filtered.length} notes as Markdown`);
        } else {
          showToast('Generating PDF...');
          await Export.exportNotesAsPDF(filtered, label);
          showToast('PDF ready');
        }
      }
    });
  }

  function renderEditor() {
    const activeNote = state.notes.find((n) => n.id === state.activeNoteId) || null;
    NoteEditor.render(el('ntEditorPane'), state, activeNote, {
      onCreateNote: createNewNote,
      onUpdateNote: updateNote,
      onDeleteNote: deleteNote,
      onToggleFlag: toggleFlag,
      onChangeEditorMode: (mode) => {
        state.editorMode = mode;
        renderEditor();
      },
      onMobileBackToList: () => {
        setMobileEditing(false);
        renderNoteList();
      },
      onExportNote: async (fmt, note) => {
        if (fmt === 'md') {
          Export.exportNotesAsMarkdown([note], note.title || 'Note');
          showToast('Exported note as Markdown');
        } else {
          showToast('Generating PDF...');
          await Export.exportNotesAsPDF([note], note.title || 'Note');
          showToast('PDF ready');
        }
      }
    });
  }

  function renderAll(opts = {}) {
    renderSidebar();
    renderSearchBar();
    renderNoteList();
    if (!opts.skipEditorIfTyping || !el('ntEditorPane').contains(document.activeElement)) {
      renderEditor();
    }
  }

  // ─── MODALS (Subject Manager, Tag Manager, Backup/Sync) ────

  function saveSubjectsChange() {
    state.subjectsUpdatedAt = Date.now();
    state.subjectsDirty = true;
    Storage.saveLocalSubjects(state.subjects, state.subjectsUpdatedAt);
    schedulePersist(true);
    renderAll();
    if (state.activeModal === 'subjects') renderModalContent('subjects');
  }

  function openModal(type) {
    state.activeModal = type;
    const overlay = el('ntModalOverlay');
    if (overlay) overlay.classList.add('nt-open');
    renderModalContent(type);
  }

  function closeModal() {
    state.activeModal = null;
    const overlay = el('ntModalOverlay');
    if (overlay) overlay.classList.remove('nt-open');
  }

  function renderModalContent(type) {
    const titleEl = el('ntModalTitle');
    const bodyEl = el('ntModalBody');
    if (!titleEl || !bodyEl) return;

    if (type === 'subjects') {
      titleEl.textContent = 'Manage Subjects & Sub-subjects';
      SubjectSidebar.renderManagerModal(bodyEl, state, {
        onAddSubject: (name) => {
          if (state.subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
            alert('Subject already exists.');
            return;
          }
          state.subjects.push({ id: Storage.generateId('sub'), name, subSubjects: [] });
          saveSubjectsChange();
          showToast(`Added subject "${name}"`);
        },
        onMoveSubject: (idx, dir) => {
          const next = idx + dir;
          if (next < 0 || next >= state.subjects.length) return;
          const tmp = state.subjects[idx];
          state.subjects[idx] = state.subjects[next];
          state.subjects[next] = tmp;
          saveSubjectsChange();
        },
        onRenameSubject: (idx) => {
          const sub = state.subjects[idx];
          if (!sub) return;
          const nextName = prompt('Rename subject:', sub.name);
          if (!nextName || !nextName.trim() || nextName.trim() === sub.name) return;
          const clean = nextName.trim();
          const oldName = sub.name;
          sub.name = clean;
          state.notes.forEach((n) => {
            if (n.subject === oldName) {
              n.subject = clean;
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          if (state.selectedSubject === oldName) state.selectedSubject = clean;
          saveSubjectsChange();
          showToast(`Renamed to "${clean}"`);
        },
        onDeleteSubject: (idx) => {
          const sub = state.subjects[idx];
          if (!sub) return;
          if (state.subjects.length <= 1) {
            alert('Keep at least one subject.');
            return;
          }
          const count = state.notes.filter((n) => n.subject === sub.name).length;
          const fallback = state.subjects.find((_, i) => i !== idx).name;
          const msg = count > 0
            ? `Delete "${sub.name}"? Its ${count} note(s) will be moved to "${fallback}".`
            : `Delete subject "${sub.name}"?`;
          if (!confirm(msg)) return;

          state.notes.forEach((n) => {
            if (n.subject === sub.name) {
              n.subject = fallback;
              n.subSubject = '';
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          if (state.selectedSubject === sub.name) {
            state.selectedSubject = '';
            state.selectedSubSubject = '';
          }
          state.subjects.splice(idx, 1);
          saveSubjectsChange();
          showToast(`Deleted "${sub.name}"`);
        },
        onAddSubSubject: (idx) => {
          const sub = state.subjects[idx];
          if (!sub) return;
          const name = prompt(`Add sub-subject under "${sub.name}" (e.g. Jan 2027):`);
          if (!name || !name.trim()) return;
          const clean = name.trim();
          if (sub.subSubjects.some((c) => c.toLowerCase() === clean.toLowerCase())) {
            alert('Sub-subject already exists.');
            return;
          }
          sub.subSubjects.push(clean);
          saveSubjectsChange();
          showToast(`Added "${clean}"`);
        },
        onMoveSubSubject: (si, ci, dir) => {
          const sub = state.subjects[si];
          if (!sub) return;
          const next = ci + dir;
          if (next < 0 || next >= sub.subSubjects.length) return;
          const tmp = sub.subSubjects[ci];
          sub.subSubjects[ci] = sub.subSubjects[next];
          sub.subSubjects[next] = tmp;
          saveSubjectsChange();
        },
        onRenameSubSubject: (si, ci) => {
          const sub = state.subjects[si];
          if (!sub || !sub.subSubjects[ci]) return;
          const oldChild = sub.subSubjects[ci];
          const next = prompt('Rename sub-subject:', oldChild);
          if (!next || !next.trim() || next.trim() === oldChild) return;
          const clean = next.trim();
          sub.subSubjects[ci] = clean;
          state.notes.forEach((n) => {
            if (n.subject === sub.name && n.subSubject === oldChild) {
              n.subSubject = clean;
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          if (state.selectedSubject === sub.name && state.selectedSubSubject === oldChild) {
            state.selectedSubSubject = clean;
          }
          saveSubjectsChange();
        },
        onDeleteSubSubject: (si, ci) => {
          const sub = state.subjects[si];
          if (!sub || !sub.subSubjects[ci]) return;
          const child = sub.subSubjects[ci];
          if (!confirm(`Delete sub-subject "${child}"? Notes inside will stay under "${sub.name}".`)) return;
          state.notes.forEach((n) => {
            if (n.subject === sub.name && n.subSubject === child) {
              n.subSubject = '';
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          if (state.selectedSubject === sub.name && state.selectedSubSubject === child) {
            state.selectedSubSubject = '';
          }
          sub.subSubjects.splice(ci, 1);
          saveSubjectsChange();
        }
      });
      return;
    }

    if (type === 'tags') {
      titleEl.textContent = 'Tag Management';
      TagInput.renderManagerModal(bodyEl, state, {
        onFilterByTag: (tag) => {
          if (!state.filters.tags.includes(tag)) state.filters.tags.push(tag);
          state.filtersOpen = true;
          closeModal();
          closeDrawer();
          setMobileEditing(false);
          renderAll();
        },
        onRenameTag: (oldTag) => {
          const next = prompt(`Rename tag "#${oldTag}" across all notes:`, oldTag);
          if (!next || !next.trim() || next.trim() === oldTag) return;
          const clean = next.trim().replace(/^#+/, '');
          state.notes.forEach((n) => {
            if ((n.tags || []).includes(oldTag)) {
              n.tags = Array.from(new Set(n.tags.map((t) => (t === oldTag ? clean : t))));
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          state.filters.tags = state.filters.tags.map((t) => (t === oldTag ? clean : t));
          schedulePersist(true);
          renderAll();
          renderModalContent('tags');
          showToast(`Renamed #${oldTag} → #${clean}`);
        },
        onMergeTags: (sourceTags, targetRaw) => {
          const target = targetRaw.trim().replace(/^#+/, '');
          if (!target) return;
          const srcSet = new Set(sourceTags);
          state.notes.forEach((n) => {
            if ((n.tags || []).some((t) => srcSet.has(t))) {
              const nextTags = n.tags.map((t) => (srcSet.has(t) ? target : t));
              n.tags = Array.from(new Set(nextTags));
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          schedulePersist(true);
          renderAll();
          renderModalContent('tags');
          showToast(`Merged ${sourceTags.length} tags into #${target}`);
        },
        onDeleteTag: (tag) => {
          if (!confirm(`Remove tag "#${tag}" from all notes?`)) return;
          state.notes.forEach((n) => {
            if ((n.tags || []).includes(tag)) {
              n.tags = n.tags.filter((t) => t !== tag);
              n.updatedAt = new Date().toISOString();
              state.dirtyIds.add(n.id);
            }
          });
          state.filters.tags = state.filters.tags.filter((t) => t !== tag);
          schedulePersist(true);
          renderAll();
          renderModalContent('tags');
          showToast(`Deleted tag #${tag}`);
        }
      });
      return;
    }

    if (type === 'backup') {
      titleEl.textContent = 'Backup, Restore & Cross-Device Sync';
      const curKey = Storage.getUserKey();
      const modeDesc =
        state.syncMode === 'supabase'
          ? 'Connected to Supabase Free Tier — notes sync automatically across all devices.'
          : state.syncMode === 'local-file'
          ? 'Connected to local server storage (data/notes_store.json) + browser localStorage.'
          : 'Running in browser localStorage mode. Add SUPABASE_URL & SUPABASE_ANON_KEY on Vercel for cross-device cloud sync, or use JSON Export/Import below.';

      bodyEl.innerHTML = `
        <div class="nt-backup-card">
          <h4>☁️ Sync Status (${Markdown.escapeHtml(state.syncMode)})</h4>
          <p>${Markdown.escapeHtml(modeDesc)}</p>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:4px;">
            <label style="font-size:12px; font-weight:700;">Workspace Sync Key:</label>
            <input type="text" id="ntWorkspaceKeyInput" class="nt-input" style="max-width:200px;" value="${Markdown.escapeHtml(curKey)}" />
            <button type="button" id="ntSaveKeySyncBtn" class="nt-btn nt-btn-secondary nt-btn-sm">Save & Sync</button>
          </div>
        </div>

        <div class="nt-backup-card">
          <h4>📦 JSON Backup & Restore</h4>
          <p>Export all ${state.notes.length} notes and your custom subject tree as a portable JSON file, or restore from an existing backup.</p>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" id="ntJsonExportBtn" class="nt-btn nt-btn-primary nt-btn-sm">⬇ Download JSON Backup</button>
            <label class="nt-btn nt-btn-secondary nt-btn-sm" style="cursor:pointer;">
              ⬆ Import JSON Backup
              <input type="file" id="ntJsonImportInput" accept=".json,application/json" style="display:none;" />
            </label>
          </div>
        </div>
      `;

      bodyEl.querySelector('#ntSaveKeySyncBtn').addEventListener('click', async () => {
        const nextKey = Storage.setUserKey(bodyEl.querySelector('#ntWorkspaceKeyInput').value);
        showToast(`Sync key set to "${nextKey}" — syncing...`);
        await syncWithCloud(false);
        renderModalContent('backup');
      });

      bodyEl.querySelector('#ntJsonExportBtn').addEventListener('click', () => {
        const payload = Storage.createBackupPayload(state.notes, state.subjects);
        const dateTag = new Date().toISOString().slice(0, 10);
        Export.downloadBlob(payload, `saankalp_prelims_notes_${dateTag}.json`, 'application/json');
        showToast('JSON backup downloaded');
      });

      bodyEl.querySelector('#ntJsonImportInput').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const imported = Storage.parseBackupPayload(String(reader.result || ''));
            const replace = confirm(
              `Found ${imported.notes.length} notes in backup.\n\nPress OK to MERGE with existing notes, or Cancel to abort.`
            );
            if (!replace) return;

            state.notes = Storage.mergeNotes(state.notes, imported.notes, []);
            imported.notes.forEach((n) => state.dirtyIds.add(n.id));
            if (imported.subjects) {
              state.subjects = imported.subjects;
              state.subjectsUpdatedAt = Date.now();
              state.subjectsDirty = true;
              Storage.saveLocalSubjects(state.subjects, state.subjectsUpdatedAt);
            }
            schedulePersist(true);
            renderAll();
            closeModal();
            showToast(`Imported ${imported.notes.length} notes`);
          } catch (err) {
            alert('Import failed: ' + err.message);
          }
        };
        reader.readAsText(file);
      });
    }
  }

  // ─── INIT & GLOBAL SHORTCUTS ───────────────────────────────

  function init() {
    applyTheme(Storage.loadTheme());

    const local = Storage.loadLocalData();
    state.notes = local.notes;
    state.subjects = local.subjects;
    state.subjectsUpdatedAt = local.subjectsUpdatedAt;
    state.deletedIds = local.deletedIds;

    const initialList = getFilteredNotes();
    if (initialList.length > 0) {
      state.activeNoteId = initialList[0].id;
    }

    renderAll();

    // Header actions
    el('ntThemeToggleBtn').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    el('ntGlobalNewNoteBtn').addEventListener('click', createNewNote);
    el('ntSyncStatusBtn').addEventListener('click', () => openModal('backup'));
    el('ntDrawerToggleBtn').addEventListener('click', () => {
      const sb = el('ntSidebarPane');
      if (sb && sb.classList.contains('nt-drawer-open')) closeDrawer();
      else openDrawer();
    });
    el('ntDrawerBackdrop').addEventListener('click', closeDrawer);
    el('ntModalCloseBtn').addEventListener('click', closeModal);
    el('ntModalOverlay').addEventListener('click', (e) => {
      if (e.target && e.target.id === 'ntModalOverlay') closeModal();
    });

    // Keyboard shortcuts: Ctrl+K (Search), Ctrl+N (New Note), Escape
    document.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileEditing(false);
        closeDrawer();
        const s = el('ntGlobalSearchInput');
        if (s) {
          s.focus();
          s.select();
        }
      } else if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        createNewNote();
      } else if (e.key === 'Escape') {
        if (state.activeModal) closeModal();
        else closeDrawer();
      }
    });

    // Flush pending saves before tab closes
    window.addEventListener('beforeunload', () => {
      Storage.saveLocalNotes(state.notes);
      Storage.saveLocalDeletedIds(state.deletedIds);
    });

    // Initial cloud pull
    syncWithCloud(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
