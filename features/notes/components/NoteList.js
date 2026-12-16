/**
 * NOTE LIST COMPONENT
 * High-speed batched rendering for 1000+ notes with highlighted search terms,
 * clickable tags, word counts, last-edited times, empty states, and batch export.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  const PAGE_SIZE = 60;

  function renderNoteList(container, state, filteredNotes, callbacks) {
    if (!container) return;
    const {
      escapeHtml,
      highlightText,
      getWordCount,
      buildSnippet,
      formatRelativeTime,
      formatFullDate
    } = window.NotesModules.Markdown;

    const query = state.filters.query || '';
    const limit = state.listLimit || PAGE_SIZE;
    const visibleNotes = filteredNotes.slice(0, limit);
    const hasMore = filteredNotes.length > visibleNotes.length;

    let headingLabel = 'All Notes';
    if (state.selectedSubject) {
      headingLabel = state.selectedSubSubject
        ? `${state.selectedSubject} / ${state.selectedSubSubject}`
        : state.selectedSubject;
    } else if (state.viewMode === 'pinned') {
      headingLabel = 'Pinned Notes';
    } else if (state.viewMode === 'revise') {
      headingLabel = 'Revise Later Queue';
    } else if (state.viewMode === 'mistake') {
      headingLabel = 'Mock Test Mistakes';
    }

    let listBodyHtml = '';

    if (state.notes.length === 0) {
      listBodyHtml = `
        <div class="nt-empty-state">
          <div class="nt-empty-icon">📝</div>
          <h3>No notes yet, create your first note</h3>
          <p>Start capturing UPSC Prelims facts, Laxmikanth summaries, mnemonics, or mock-test learnings.</p>
          <button type="button" class="nt-btn nt-btn-primary" id="ntEmptyCreateBtn">+ Create First Note</button>
        </div>
      `;
    } else if (filteredNotes.length === 0) {
      listBodyHtml = `
        <div class="nt-empty-state">
          <div class="nt-empty-icon">🔍</div>
          <h3>No matching notes found</h3>
          <p>Try clearing your search query or adjusting the active subject, tag, or date filters.</p>
          <div class="nt-empty-actions">
            <button type="button" class="nt-btn nt-btn-secondary" id="ntEmptyResetBtn">Reset Filters</button>
            <button type="button" class="nt-btn nt-btn-primary" id="ntEmptyCreateFilteredBtn">+ New Note Here</button>
          </div>
        </div>
      `;
    } else {
      const cardsHtml = visibleNotes
        .map((note) => {
          const isSelected = state.activeNoteId === note.id;
          const words = getWordCount(note.content);
          const snippet = buildSnippet(note, query);
          const loc = note.subSubject ? `${note.subject} › ${note.subSubject}` : note.subject;
          const relTime = formatRelativeTime(note.updatedAt);
          const fullTime = formatFullDate(note.updatedAt);

          const tagsHtml = (note.tags || [])
            .map(
              (t) =>
                `<button type="button" class="nt-card-tag ${
                  state.filters.tags.includes(t) ? 'nt-tag-matched' : ''
                }" data-card-tag="${escapeHtml(t)}" title="Filter by #${escapeHtml(t)}">#${highlightText(t, query)}</button>`
            )
            .join('');

          return `
            <article class="nt-note-card ${isSelected ? 'nt-selected' : ''} ${note.pinned ? 'nt-pinned' : ''}" data-note-id="${escapeHtml(note.id)}" tabindex="0">
              <div class="nt-card-top">
                <span class="nt-card-subject">${escapeHtml(loc)}</span>
                <div class="nt-card-flags">
                  <button type="button" class="nt-flag-btn ${note.pinned ? 'nt-on-pin' : ''}" data-toggle-flag="pinned" data-id="${escapeHtml(note.id)}" title="${note.pinned ? 'Unpin' : 'Pin note'}">★</button>
                  <button type="button" class="nt-flag-btn ${note.reviseLater ? 'nt-on-revise' : ''}" data-toggle-flag="reviseLater" data-id="${escapeHtml(note.id)}" title="${note.reviseLater ? 'Remove Revise Later' : 'Flag Revise Later'}">🔁</button>
                  <button type="button" class="nt-flag-btn ${note.mistake ? 'nt-on-mistake' : ''}" data-toggle-flag="mistake" data-id="${escapeHtml(note.id)}" title="${note.mistake ? 'Unmark Mistake' : 'Mark as Mock Mistake'}">⚠️</button>
                </div>
              </div>

              <h4 class="nt-card-title">${highlightText(note.title || 'Untitled Note', query)}</h4>
              <p class="nt-card-snippet">${highlightText(snippet, query)}</p>

              ${tagsHtml ? `<div class="nt-card-tags">${tagsHtml}</div>` : ''}

              <div class="nt-card-meta">
                <div class="nt-card-meta-left">
                  ${note.source ? `<span class="nt-source-badge">${highlightText(note.source, query)}</span>` : ''}
                  <span>${words} word${words === 1 ? '' : 's'}</span>
                </div>
                <span class="nt-card-time" title="Edited ${escapeHtml(fullTime)}">${escapeHtml(relTime)}</span>
              </div>
            </article>
          `;
        })
        .join('');

      const loadMoreHtml = hasMore
        ? `<button type="button" class="nt-load-more-btn" id="ntLoadMoreBtn">Load ${Math.min(PAGE_SIZE, filteredNotes.length - visibleNotes.length)} more (${filteredNotes.length - visibleNotes.length} remaining)</button>`
        : '';

      listBodyHtml = `<div class="nt-cards-stack">${cardsHtml}${loadMoreHtml}</div>`;
    }

    container.innerHTML = `
      <div class="nt-list-header">
        <div class="nt-list-title-wrap">
          <h2 class="nt-list-heading" title="${escapeHtml(headingLabel)}">${escapeHtml(headingLabel)}</h2>
          <span class="nt-list-count">${filteredNotes.length} note${filteredNotes.length === 1 ? '' : 's'}</span>
        </div>
        <div class="nt-list-actions">
          ${
            filteredNotes.length > 0
              ? `
              <button type="button" class="nt-btn-xs" id="ntExportViewMdBtn" title="Export current subject/list as Markdown">.md</button>
              <button type="button" class="nt-btn-xs" id="ntExportViewPdfBtn" title="Export current subject/list as PDF">PDF</button>
            `
              : ''
          }
          <button type="button" class="nt-btn nt-btn-primary nt-btn-sm nt-list-new-btn" id="ntListNewNoteBtn" title="New Note (Ctrl+N)">+ New</button>
        </div>
      </div>
      <div class="nt-list-scroll">${listBodyHtml}</div>
    `;

    // Bind events
    container.querySelectorAll('.nt-note-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-toggle-flag]') || e.target.closest('[data-card-tag]')) return;
        callbacks.onSelectNote(card.getAttribute('data-note-id'));
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('button')) return;
          e.preventDefault();
          callbacks.onSelectNote(card.getAttribute('data-note-id'));
        }
      });
    });

    container.querySelectorAll('[data-toggle-flag]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onToggleFlag(btn.getAttribute('data-id'), btn.getAttribute('data-toggle-flag'));
      });
    });

    container.querySelectorAll('[data-card-tag]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onClickTag(btn.getAttribute('data-card-tag'));
      });
    });

    const loadMoreBtn = container.querySelector('#ntLoadMoreBtn');
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', () => callbacks.onLoadMore());

    const emptyCreate = container.querySelector('#ntEmptyCreateBtn');
    if (emptyCreate) emptyCreate.addEventListener('click', () => callbacks.onCreateNote());

    const emptyCreateFilt = container.querySelector('#ntEmptyCreateFilteredBtn');
    if (emptyCreateFilt) emptyCreateFilt.addEventListener('click', () => callbacks.onCreateNote());

    const emptyReset = container.querySelector('#ntEmptyResetBtn');
    if (emptyReset) emptyReset.addEventListener('click', () => callbacks.onResetFilters());

    const listNewBtn = container.querySelector('#ntListNewNoteBtn');
    if (listNewBtn) listNewBtn.addEventListener('click', () => callbacks.onCreateNote());

    const expMdBtn = container.querySelector('#ntExportViewMdBtn');
    if (expMdBtn) expMdBtn.addEventListener('click', () => callbacks.onExportView('md', headingLabel));

    const expPdfBtn = container.querySelector('#ntExportViewPdfBtn');
    if (expPdfBtn) expPdfBtn.addEventListener('click', () => callbacks.onExportView('pdf', headingLabel));
  }

  window.NotesModules.NoteList = {
    render: renderNoteList,
    PAGE_SIZE
  };
})();
