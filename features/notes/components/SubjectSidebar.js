/**
 * SUBJECT SIDEBAR COMPONENT
 * Smart views (All, Pinned, Revise Later, Mistakes) + expandable Subject/Sub-subject tree
 * with live note counts and Subject Management (add, rename, reorder, delete).
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  function computeCounts(notes) {
    const bySubject = {};
    const bySub = {};
    let pinned = 0;
    let reviseLater = 0;
    let mistake = 0;

    (notes || []).forEach((n) => {
      if (n.pinned) pinned++;
      if (n.reviseLater) reviseLater++;
      if (n.mistake) mistake++;
      const sub = n.subject || 'Uncategorized';
      bySubject[sub] = (bySubject[sub] || 0) + 1;
      if (n.subSubject) {
        const key = `${sub}::${n.subSubject}`;
        bySub[key] = (bySub[key] || 0) + 1;
      }
    });

    return {
      total: (notes || []).length,
      pinned,
      reviseLater,
      mistake,
      bySubject,
      bySub
    };
  }

  function renderSubjectSidebar(container, state, callbacks) {
    if (!container) return;
    const { escapeHtml } = window.NotesModules.Markdown;
    const counts = computeCounts(state.notes);
    const expanded = state.expandedSubjects || {};

    const smartViews = [
      { id: 'all', label: 'All Notes', icon: '📚', count: counts.total },
      { id: 'pinned', label: 'Pinned', icon: '⭐', count: counts.pinned },
      { id: 'revise', label: 'Revise Later', icon: '🔁', count: counts.reviseLater },
      { id: 'mistake', label: 'Mock Mistakes', icon: '⚠️', count: counts.mistake }
    ];

    const smartHtml = smartViews
      .map((v) => {
        const isActive = state.viewMode === v.id && !state.selectedSubject;
        return `
          <button type="button" class="nt-side-item ${isActive ? 'nt-active' : ''}" data-smart-view="${v.id}">
            <span class="nt-side-label"><span class="nt-side-ico">${v.icon}</span><span>${escapeHtml(v.label)}</span></span>
            <span class="nt-count-pill">${v.count}</span>
          </button>
        `;
      })
      .join('');

    const subjectsHtml = (state.subjects || [])
      .map((sub, sIdx) => {
        const subCount = counts.bySubject[sub.name] || 0;
        const hasChildren = Array.isArray(sub.subSubjects) && sub.subSubjects.length > 0;
        const isExpanded = expanded[sub.id] !== undefined ? expanded[sub.id] : true;
        const isSubActive = state.selectedSubject === sub.name && !state.selectedSubSubject;

        const childrenHtml = hasChildren && isExpanded
          ? `<div class="nt-sub-list">
              ${sub.subSubjects
                .map((child) => {
                  const cCount = counts.bySub[`${sub.name}::${child}`] || 0;
                  const isChildActive =
                    state.selectedSubject === sub.name && state.selectedSubSubject === child;
                  return `
                    <button type="button" class="nt-sub-item ${isChildActive ? 'nt-active' : ''}"
                      data-subject="${escapeHtml(sub.name)}" data-subsubject="${escapeHtml(child)}">
                      <span class="nt-sub-name">${escapeHtml(child)}</span>
                      <span class="nt-count-pill">${cCount}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>`
          : '';

        return `
          <div class="nt-subject-group" data-sub-idx="${sIdx}">
            <div class="nt-subject-row ${isSubActive ? 'nt-active' : ''}">
              ${
                hasChildren
                  ? `<button type="button" class="nt-expand-btn" data-toggle-expand="${escapeHtml(sub.id)}" aria-label="Toggle sub-subjects">${isExpanded ? '▾' : '▸'}</button>`
                  : `<span class="nt-expand-spacer"></span>`
              }
              <button type="button" class="nt-subject-btn" data-subject="${escapeHtml(sub.name)}">
                <span class="nt-subject-name" title="${escapeHtml(sub.name)}">${escapeHtml(sub.name)}</span>
                <span class="nt-count-pill">${subCount}</span>
              </button>
            </div>
            ${childrenHtml}
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="nt-sidebar-inner">
        <div class="nt-sidebar-section">
          <div class="nt-sidebar-heading">Views</div>
          <div class="nt-smart-list">${smartHtml}</div>
        </div>

        <div class="nt-sidebar-section nt-sidebar-subjects-wrap">
          <div class="nt-sidebar-heading-row">
            <span class="nt-sidebar-heading">GS Subjects</span>
            <button type="button" class="nt-mini-link" id="ntManageSubjectsBtn" title="Add, rename, reorder or delete subjects">Manage</button>
          </div>
          <div class="nt-subjects-tree">${subjectsHtml}</div>
        </div>

        <div class="nt-sidebar-footer">
          <button type="button" class="nt-footer-btn" id="ntOpenTagManagerBtn">🏷️ Manage Tags</button>
          <button type="button" class="nt-footer-btn" id="ntOpenBackupBtn">💾 Backup & Sync</button>
        </div>
      </div>
    `;

    // Event bindings
    container.querySelectorAll('[data-smart-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectSmartView(btn.getAttribute('data-smart-view'));
      });
    });

    container.querySelectorAll('[data-toggle-expand]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onToggleExpand(btn.getAttribute('data-toggle-expand'));
      });
    });

    container.querySelectorAll('.nt-subject-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectSubject(btn.getAttribute('data-subject'), '');
      });
    });

    container.querySelectorAll('.nt-sub-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectSubject(
          btn.getAttribute('data-subject'),
          btn.getAttribute('data-subsubject')
        );
      });
    });

    const manageBtn = container.querySelector('#ntManageSubjectsBtn');
    if (manageBtn) manageBtn.addEventListener('click', () => callbacks.onOpenSubjectManager());

    const tagMgrBtn = container.querySelector('#ntOpenTagManagerBtn');
    if (tagMgrBtn) tagMgrBtn.addEventListener('click', () => callbacks.onOpenTagManager());

    const backupBtn = container.querySelector('#ntOpenBackupBtn');
    if (backupBtn) backupBtn.addEventListener('click', () => callbacks.onOpenBackupModal());
  }

  function renderSubjectManagerModal(modalBody, state, callbacks) {
    if (!modalBody) return;
    const { escapeHtml } = window.NotesModules.Markdown;
    const counts = computeCounts(state.notes);

    const rowsHtml = (state.subjects || [])
      .map((sub, idx) => {
        const subCount = counts.bySubject[sub.name] || 0;
        const childrenHtml = (sub.subSubjects || [])
          .map((child, cIdx) => {
            const cCount = counts.bySub[`${sub.name}::${child}`] || 0;
            return `
              <div class="nt-sm-child-row">
                <span class="nt-sm-child-name">↳ ${escapeHtml(child)} <small>(${cCount})</small></span>
                <div class="nt-sm-actions">
                  <button type="button" class="nt-icon-sm" data-sub-up="${idx}:${cIdx}" ${cIdx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
                  <button type="button" class="nt-icon-sm" data-sub-down="${idx}:${cIdx}" ${cIdx === sub.subSubjects.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
                  <button type="button" class="nt-icon-sm" data-sub-rename="${idx}:${cIdx}" title="Rename">✎</button>
                  <button type="button" class="nt-icon-sm nt-danger" data-sub-del="${idx}:${cIdx}" title="Delete">✕</button>
                </div>
              </div>
            `;
          })
          .join('');

        return `
          <div class="nt-sm-card">
            <div class="nt-sm-row">
              <div class="nt-sm-title">
                <strong>${escapeHtml(sub.name)}</strong>
                <span class="nt-count-pill">${subCount} notes</span>
              </div>
              <div class="nt-sm-actions">
                <button type="button" class="nt-icon-sm" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
                <button type="button" class="nt-icon-sm" data-move-down="${idx}" ${idx === state.subjects.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
                <button type="button" class="nt-icon-sm" data-add-child="${idx}" title="Add Sub-subject">+ Sub</button>
                <button type="button" class="nt-icon-sm" data-rename-sub="${idx}" title="Rename Subject">✎</button>
                <button type="button" class="nt-icon-sm nt-danger" data-del-sub="${idx}" title="Delete Subject">✕</button>
              </div>
            </div>
            ${childrenHtml ? `<div class="nt-sm-children">${childrenHtml}</div>` : ''}
          </div>
        `;
      })
      .join('');

    modalBody.innerHTML = `
      <div class="nt-sm-add-bar">
        <input type="text" id="ntNewSubjectInput" class="nt-input" placeholder="New subject name (e.g. Ethics, Society)..." />
        <button type="button" id="ntAddSubjectBtn" class="nt-btn nt-btn-primary">+ Add Subject</button>
      </div>
      <div class="nt-sm-list">${rowsHtml}</div>
    `;

    const inputEl = modalBody.querySelector('#ntNewSubjectInput');
    const addBtn = modalBody.querySelector('#ntAddSubjectBtn');
    const doAdd = () => {
      const val = inputEl.value.trim();
      if (!val) return;
      callbacks.onAddSubject(val);
      inputEl.value = '';
    };
    addBtn.addEventListener('click', doAdd);
    inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });

    modalBody.querySelectorAll('[data-move-up]').forEach((b) =>
      b.addEventListener('click', () => callbacks.onMoveSubject(Number(b.getAttribute('data-move-up')), -1))
    );
    modalBody.querySelectorAll('[data-move-down]').forEach((b) =>
      b.addEventListener('click', () => callbacks.onMoveSubject(Number(b.getAttribute('data-move-down')), 1))
    );
    modalBody.querySelectorAll('[data-rename-sub]').forEach((b) =>
      b.addEventListener('click', () => callbacks.onRenameSubject(Number(b.getAttribute('data-rename-sub'))))
    );
    modalBody.querySelectorAll('[data-del-sub]').forEach((b) =>
      b.addEventListener('click', () => callbacks.onDeleteSubject(Number(b.getAttribute('data-del-sub'))))
    );
    modalBody.querySelectorAll('[data-add-child]').forEach((b) =>
      b.addEventListener('click', () => callbacks.onAddSubSubject(Number(b.getAttribute('data-add-child'))))
    );

    modalBody.querySelectorAll('[data-sub-up]').forEach((b) => {
      const [si, ci] = b.getAttribute('data-sub-up').split(':').map(Number);
      b.addEventListener('click', () => callbacks.onMoveSubSubject(si, ci, -1));
    });
    modalBody.querySelectorAll('[data-sub-down]').forEach((b) => {
      const [si, ci] = b.getAttribute('data-sub-down').split(':').map(Number);
      b.addEventListener('click', () => callbacks.onMoveSubSubject(si, ci, 1));
    });
    modalBody.querySelectorAll('[data-sub-rename]').forEach((b) => {
      const [si, ci] = b.getAttribute('data-sub-rename').split(':').map(Number);
      b.addEventListener('click', () => callbacks.onRenameSubSubject(si, ci));
    });
    modalBody.querySelectorAll('[data-sub-del]').forEach((b) => {
      const [si, ci] = b.getAttribute('data-sub-del').split(':').map(Number);
      b.addEventListener('click', () => callbacks.onDeleteSubSubject(si, ci));
    });
  }

  window.NotesModules.SubjectSidebar = {
    render: renderSubjectSidebar,
    renderManagerModal: renderSubjectManagerModal,
    computeCounts
  };
})();
