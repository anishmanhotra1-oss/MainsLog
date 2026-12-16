/**
 * NOTE EDITOR COMPONENT
 * Full Markdown + Mnemonic/Trick block editor with autosave, Edit/Split/Preview modes,
 * formatting toolbar, subject/sub-subject/source selectors, TagInput, flags, and export.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  function insertAtCursor(textarea, before, after, placeholder) {
    if (!textarea) return;
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const val = textarea.value;
    const selected = val.slice(start, end) || placeholder || '';
    const replacement = before + selected + after;
    textarea.value = val.slice(0, start) + replacement + val.slice(end);
    textarea.focus();
    const cursorStart = start + before.length;
    const cursorEnd = cursorStart + selected.length;
    textarea.setSelectionRange(cursorStart, cursorEnd);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function renderNoteEditor(container, state, activeNote, callbacks) {
    if (!container) return;
    const {
      escapeHtml,
      renderMarkdown,
      getWordCount,
      formatFullDate
    } = window.NotesModules.Markdown;
    const { DEFAULT_SOURCES } = window.NotesModules.Storage;
    const TagInput = window.NotesModules.TagInput;

    if (!activeNote) {
      container.innerHTML = `
        <div class="nt-editor-empty">
          <div class="nt-empty-icon">📖</div>
          <h3>Select a note or create a new one</h3>
          <p>Use <kbd>Ctrl+N</kbd> to start a fresh note or <kbd>Ctrl+K</kbd> to search across all your UPSC Prelims notes.</p>
          <button type="button" class="nt-btn nt-btn-primary" id="ntEditorEmptyNewBtn">+ Create New Note</button>
        </div>
      `;
      const btn = container.querySelector('#ntEditorEmptyNewBtn');
      if (btn) btn.addEventListener('click', () => callbacks.onCreateNote());
      return;
    }

    const mode = state.editorMode || 'split'; // 'edit' | 'split' | 'preview'
    const subjects = state.subjects || [];
    const currentSubObj = subjects.find((s) => s.name === activeNote.subject) || null;
    const subSubjects = currentSubObj ? currentSubObj.subSubjects || [] : [];

    // Collect all known sources for datalist
    const sourceSet = new Set(DEFAULT_SOURCES);
    (state.notes || []).forEach((n) => { if (n.source) sourceSet.add(n.source); });
    const datalistOptions = Array.from(sourceSet)
      .sort()
      .map((s) => `<option value="${escapeHtml(s)}"></option>`)
      .join('');

    const subjectOptions = subjects
      .map(
        (s) =>
          `<option value="${escapeHtml(s.name)}" ${activeNote.subject === s.name ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
      )
      .join('') +
      (!currentSubObj && activeNote.subject
        ? `<option value="${escapeHtml(activeNote.subject)}" selected>${escapeHtml(activeNote.subject)}</option>`
        : '');

    const subSubjectOptions = ['<option value="">No sub-folder</option>']
      .concat(
        subSubjects.map(
          (ss) =>
            `<option value="${escapeHtml(ss)}" ${activeNote.subSubject === ss ? 'selected' : ''}>${escapeHtml(ss)}</option>`
        )
      )
      .concat(
        activeNote.subSubject && !subSubjects.includes(activeNote.subSubject)
          ? [`<option value="${escapeHtml(activeNote.subSubject)}" selected>${escapeHtml(activeNote.subSubject)}</option>`]
          : []
      )
      .join('');

    const words = getWordCount(activeNote.content);

    container.innerHTML = `
      <div class="nt-editor-shell nt-mode-${mode}">
        <div class="nt-editor-topbar">
          <div class="nt-editor-top-left">
            <button type="button" class="nt-btn-icon nt-mobile-back-btn" id="ntEditorBackBtn" title="Back to notes list">← List</button>
            <span class="nt-save-badge nt-save-${state.saveStatus || 'saved'}" id="ntSaveStatusBadge">
              ${state.saveStatus === 'saving' ? 'Saving...' : '✓ Saved'}
            </span>
          </div>

          <div class="nt-editor-top-right">
            <div class="nt-seg-control" role="tablist" aria-label="Editor view mode">
              <button type="button" class="nt-seg-btn ${mode === 'edit' ? 'nt-active' : ''}" data-ed-mode="edit">Edit</button>
              <button type="button" class="nt-seg-btn ${mode === 'split' ? 'nt-active' : ''}" data-ed-mode="split">Split</button>
              <button type="button" class="nt-seg-btn ${mode === 'preview' ? 'nt-active' : ''}" data-ed-mode="preview">Preview</button>
            </div>

            <button type="button" class="nt-btn-xs" id="ntExportNoteMdBtn" title="Download note as Markdown">.md</button>
            <button type="button" class="nt-btn-xs" id="ntExportNotePdfBtn" title="Download note as PDF">PDF</button>
            <button type="button" class="nt-btn-xs nt-danger" id="ntDeleteNoteBtn" title="Delete note">Delete</button>
          </div>
        </div>

        <div class="nt-editor-head">
          <input
            type="text"
            id="ntEditorTitleInput"
            class="nt-editor-title-input"
            placeholder="Note title (e.g. Fundamental Rights — Art 21 & Due Process)..."
            value="${escapeHtml(activeNote.title)}"
          />

          <div class="nt-editor-meta-grid">
            <label class="nt-meta-field">
              <span>Subject</span>
              <select id="ntEditorSubjectSel" class="nt-select">${subjectOptions}</select>
            </label>

            <label class="nt-meta-field">
              <span>Sub-subject</span>
              <select id="ntEditorSubSubjectSel" class="nt-select">${subSubjectOptions}</select>
            </label>

            <label class="nt-meta-field">
              <span>Source</span>
              <input type="text" id="ntEditorSourceInput" class="nt-input" list="ntSourcesDatalist" placeholder="NCERT, Laxmikanth, PMF IAS..." value="${escapeHtml(activeNote.source)}" />
              <datalist id="ntSourcesDatalist">${datalistOptions}</datalist>
            </label>

            <div class="nt-meta-flags">
              <button type="button" class="nt-pill-toggle ${activeNote.pinned ? 'nt-pin-on' : ''}" id="ntEdPinBtn">★ Pin</button>
              <button type="button" class="nt-pill-toggle ${activeNote.reviseLater ? 'nt-revise-on' : ''}" id="ntEdReviseBtn">🔁 Revise Later</button>
              <button type="button" class="nt-pill-toggle ${activeNote.mistake ? 'nt-mistake-on' : ''}" id="ntEdMistakeBtn">⚠️ Mistake</button>
            </div>
          </div>

          <div id="ntEditorTagMount"></div>
        </div>

        <div class="nt-toolbar" ${mode === 'preview' ? 'style="display:none;"' : ''}>
          <button type="button" class="nt-tb-btn" data-tb="h1" title="Heading 1">H1</button>
          <button type="button" class="nt-tb-btn" data-tb="h2" title="Heading 2">H2</button>
          <button type="button" class="nt-tb-btn" data-tb="h3" title="Heading 3">H3</button>
          <span class="nt-tb-sep"></span>
          <button type="button" class="nt-tb-btn" data-tb="bold" title="Bold"><strong>B</strong></button>
          <button type="button" class="nt-tb-btn" data-tb="italic" title="Italic"><em>I</em></button>
          <button type="button" class="nt-tb-btn" data-tb="ul" title="Bullet list">• List</button>
          <button type="button" class="nt-tb-btn" data-tb="ol" title="Numbered list">1. List</button>
          <button type="button" class="nt-tb-btn" data-tb="table" title="Insert Markdown Table">▦ Table</button>
          <button type="button" class="nt-tb-btn" data-tb="link" title="Insert Link">🔗 Link</button>
          <span class="nt-tb-sep"></span>
          <button type="button" class="nt-tb-btn nt-tb-mnemonic" data-tb="mnemonic" title="Insert Mnemonic / Memory Trick Block">🧠 Mnemonic / Trick</button>
        </div>

        <div class="nt-editor-panes">
          <div class="nt-pane-write">
            <textarea
              id="ntEditorBodyTextarea"
              class="nt-editor-textarea"
              placeholder="Write your UPSC Prelims notes in Markdown...&#10;&#10;Tips:&#10;• Use ## Headings, **bold**, bullet lists, tables&#10;• Click '🧠 Mnemonic / Trick' above for a highlighted memory box"
            >${escapeHtml(activeNote.content)}</textarea>
          </div>
          <div class="nt-pane-preview nt-markdown-body" id="ntEditorPreviewPane">
            ${renderMarkdown(activeNote.content)}
          </div>
        </div>

        <div class="nt-editor-footer">
          <span id="ntEditorWordCount">${words} word${words === 1 ? '' : 's'}</span>
          <span>Created: ${escapeHtml(formatFullDate(activeNote.createdAt))}</span>
          <span id="ntEditorUpdatedLabel">Edited: ${escapeHtml(formatFullDate(activeNote.updatedAt))}</span>
        </div>
      </div>
    `;

    // Mount TagInput
    const tagMount = container.querySelector('#ntEditorTagMount');
    const mountTags = (tags) => {
      TagInput.render(tagMount, tags, state.notes, {
        onChange: (nextTags) => {
          callbacks.onUpdateNote(activeNote.id, { tags: nextTags });
          mountTags(nextTags);
        }
      });
    };
    mountTags(activeNote.tags || []);

    // Bind editor inputs
    const titleInput = container.querySelector('#ntEditorTitleInput');
    const bodyTextarea = container.querySelector('#ntEditorBodyTextarea');
    const previewPane = container.querySelector('#ntEditorPreviewPane');
    const wordEl = container.querySelector('#ntEditorWordCount');
    const subjectSel = container.querySelector('#ntEditorSubjectSel');
    const subSubjectSel = container.querySelector('#ntEditorSubSubjectSel');
    const sourceInput = container.querySelector('#ntEditorSourceInput');

    if (titleInput) {
      titleInput.addEventListener('input', () => {
        callbacks.onUpdateNote(activeNote.id, { title: titleInput.value }, { skipFullReRender: true });
      });
    }

    if (bodyTextarea) {
      bodyTextarea.addEventListener('input', () => {
        const val = bodyTextarea.value;
        if (previewPane && (state.editorMode === 'split' || state.editorMode === 'preview')) {
          previewPane.innerHTML = renderMarkdown(val);
        }
        if (wordEl) {
          const w = getWordCount(val);
          wordEl.textContent = `${w} word${w === 1 ? '' : 's'}`;
        }
        callbacks.onUpdateNote(activeNote.id, { content: val }, { skipFullReRender: true });
      });
    }

    if (subjectSel) {
      subjectSel.addEventListener('change', () => {
        const nextSub = subjectSel.value;
        const found = (state.subjects || []).find((s) => s.name === nextSub);
        const firstChild = found && found.subSubjects && found.subSubjects.length > 0 ? '' : '';
        callbacks.onUpdateNote(activeNote.id, { subject: nextSub, subSubject: firstChild });
      });
    }

    if (subSubjectSel) {
      subSubjectSel.addEventListener('change', () => {
        callbacks.onUpdateNote(activeNote.id, { subSubject: subSubjectSel.value });
      });
    }

    if (sourceInput) {
      sourceInput.addEventListener('input', () => {
        callbacks.onUpdateNote(activeNote.id, { source: sourceInput.value }, { skipFullReRender: true });
      });
    }

    // Flag buttons
    const pinBtn = container.querySelector('#ntEdPinBtn');
    if (pinBtn) pinBtn.addEventListener('click', () => callbacks.onToggleFlag(activeNote.id, 'pinned'));
    const revBtn = container.querySelector('#ntEdReviseBtn');
    if (revBtn) revBtn.addEventListener('click', () => callbacks.onToggleFlag(activeNote.id, 'reviseLater'));
    const misBtn = container.querySelector('#ntEdMistakeBtn');
    if (misBtn) misBtn.addEventListener('click', () => callbacks.onToggleFlag(activeNote.id, 'mistake'));

    // Mode switcher
    container.querySelectorAll('[data-ed-mode]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onChangeEditorMode(btn.getAttribute('data-ed-mode')));
    });

    // Formatting toolbar
    container.querySelectorAll('[data-tb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-tb');
        switch (action) {
          case 'h1': insertAtCursor(bodyTextarea, '# ', '', 'Main Heading'); break;
          case 'h2': insertAtCursor(bodyTextarea, '## ', '', 'Section Heading'); break;
          case 'h3': insertAtCursor(bodyTextarea, '### ', '', 'Subheading'); break;
          case 'bold': insertAtCursor(bodyTextarea, '**', '**', 'important fact'); break;
          case 'italic': insertAtCursor(bodyTextarea, '*', '*', 'emphasis'); break;
          case 'ul': insertAtCursor(bodyTextarea, '\n- ', '', 'Key point'); break;
          case 'ol': insertAtCursor(bodyTextarea, '\n1. ', '', 'Step / Chronology'); break;
          case 'table':
            insertAtCursor(
              bodyTextarea,
              '\n| Feature | Details | PYQ Relevance |\n| --- | --- | --- |\n| ',
              ' | ... | High |\n',
              'Item'
            );
            break;
          case 'link': insertAtCursor(bodyTextarea, '[', '](https://example.com)', 'Reference Link'); break;
          case 'mnemonic':
            insertAtCursor(
              bodyTextarea,
              '\n:::mnemonic\n',
              '\n:::\n',
              'Acronym / Memory Trick: e.g. TRICK = ...'
            );
            break;
        }
      });
    });

    // Top actions
    const backBtn = container.querySelector('#ntEditorBackBtn');
    if (backBtn) backBtn.addEventListener('click', () => callbacks.onMobileBackToList());

    const delBtn = container.querySelector('#ntDeleteNoteBtn');
    if (delBtn) delBtn.addEventListener('click', () => callbacks.onDeleteNote(activeNote.id));

    const expMdBtn = container.querySelector('#ntExportNoteMdBtn');
    if (expMdBtn) expMdBtn.addEventListener('click', () => callbacks.onExportNote('md', activeNote));

    const expPdfBtn = container.querySelector('#ntExportNotePdfBtn');
    if (expPdfBtn) expPdfBtn.addEventListener('click', () => callbacks.onExportNote('pdf', activeNote));
  }

  window.NotesModules.NoteEditor = {
    render: renderNoteEditor
  };
})();
