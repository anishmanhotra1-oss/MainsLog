/**
 * SEARCH BAR & FILTER CONTROLS COMPONENT
 * Debounced unified search across title, body, tags, and source (150ms),
 * plus subject, multi-tag (AND/OR), source, date range, and sort controls.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  function getUniqueSources(notes) {
    const set = new Set();
    (notes || []).forEach((n) => {
      if (n.source && n.source.trim()) set.add(n.source.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  function getAllTags(notes) {
    const map = {};
    (notes || []).forEach((n) => {
      (n.tags || []).forEach((t) => {
        map[t] = (map[t] || 0) + 1;
      });
    });
    return Object.keys(map).sort((a, b) => map[b] - map[a] || a.localeCompare(b));
  }

  function renderSearchBar(container, state, callbacks) {
    if (!container) return;
    const { escapeHtml } = window.NotesModules.Markdown;
    const f = state.filters;
    const sources = getUniqueSources(state.notes);
    const allTags = getAllTags(state.notes);

    const activeFilterCount =
      (f.tags.length > 0 ? 1 : 0) +
      (f.source ? 1 : 0) +
      (f.dateFrom ? 1 : 0) +
      (f.dateTo ? 1 : 0) +
      (f.subjectOverride ? 1 : 0);

    const subjectOptions = ['<option value="">All Subjects</option>']
      .concat(
        (state.subjects || []).map(
          (s) =>
            `<option value="${escapeHtml(s.name)}" ${
              (f.subjectOverride || state.selectedSubject) === s.name ? 'selected' : ''
            }>${escapeHtml(s.name)}</option>`
        )
      )
      .join('');

    const sourceOptions = ['<option value="">All Sources</option>']
      .concat(
        sources.map(
          (src) =>
            `<option value="${escapeHtml(src)}" ${f.source === src ? 'selected' : ''}>${escapeHtml(src)}</option>`
        )
      )
      .join('');

    const tagSelectOptions = ['<option value="">+ Filter by tag...</option>']
      .concat(
        allTags
          .filter((t) => !f.tags.includes(t))
          .map((t) => `<option value="${escapeHtml(t)}">#${escapeHtml(t)}</option>`)
      )
      .join('');

    const activeTagsHtml = f.tags
      .map(
        (t) =>
          `<span class="nt-filter-chip">#${escapeHtml(t)} <button type="button" data-remove-filter-tag="${escapeHtml(t)}" aria-label="Remove tag filter">×</button></span>`
      )
      .join('');

    container.innerHTML = `
      <div class="nt-search-wrap">
        <div class="nt-search-box">
          <span class="nt-search-ico" aria-hidden="true">🔍</span>
          <input
            type="search"
            id="ntGlobalSearchInput"
            class="nt-search-input"
            placeholder="Search title, body, tags, source... (Ctrl+K)"
            value="${escapeHtml(f.query)}"
            autocomplete="off"
          />
          ${
            f.query
              ? `<button type="button" class="nt-search-clear" id="ntClearSearchBtn" title="Clear search">✕</button>`
              : ''
          }
          <button type="button" class="nt-filter-toggle-btn ${state.filtersOpen || activeFilterCount > 0 ? 'nt-active' : ''}" id="ntToggleFiltersBtn" title="Toggle filters">
            <span>Filters</span>
            ${activeFilterCount > 0 ? `<span class="nt-filter-badge">${activeFilterCount}</span>` : ''}
          </button>
        </div>

        <div class="nt-filters-panel ${state.filtersOpen ? 'nt-open' : ''}">
          <div class="nt-filters-grid">
            <label class="nt-filter-field">
              <span>Subject</span>
              <select id="ntFilterSubjectSelect" class="nt-select">${subjectOptions}</select>
            </label>

            <label class="nt-filter-field">
              <span>Source</span>
              <select id="ntFilterSourceSelect" class="nt-select">${sourceOptions}</select>
            </label>

            <label class="nt-filter-field">
              <span>From Date</span>
              <input type="date" id="ntFilterDateFrom" class="nt-input" value="${escapeHtml(f.dateFrom)}" />
            </label>

            <label class="nt-filter-field">
              <span>To Date</span>
              <input type="date" id="ntFilterDateTo" class="nt-input" value="${escapeHtml(f.dateTo)}" />
            </label>

            <label class="nt-filter-field">
              <span>Sort By</span>
              <select id="ntSortSelect" class="nt-select">
                <option value="updatedDesc" ${f.sortBy === 'updatedDesc' ? 'selected' : ''}>Recently Edited</option>
                <option value="createdDesc" ${f.sortBy === 'createdDesc' ? 'selected' : ''}>Created Date</option>
                <option value="titleAsc" ${f.sortBy === 'titleAsc' ? 'selected' : ''}>Title A-Z</option>
              </select>
            </label>

            <label class="nt-filter-field">
              <span>Add Tag Filter</span>
              <select id="ntAddTagFilterSelect" class="nt-select">${tagSelectOptions}</select>
            </label>
          </div>

          <div class="nt-tag-filter-row">
            <div class="nt-tag-chips-inline">
              ${activeTagsHtml || '<span class="nt-muted-hint">No tag filters active (click any tag on a card to filter)</span>'}
            </div>
            <div class="nt-tag-logic-actions">
              ${
                f.tags.length > 1
                  ? `<button type="button" class="nt-logic-btn" id="ntTagLogicToggle" title="Toggle match ALL vs ANY selected tags">
                      Match: <strong>${f.tagMode === 'AND' ? 'ALL (AND)' : 'ANY (OR)'}</strong>
                    </button>`
                  : ''
              }
              ${
                activeFilterCount > 0 || f.query
                  ? `<button type="button" class="nt-clear-all-btn" id="ntResetAllFiltersBtn">Reset Filters</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;

    // Debounced search input
    const searchInput = container.querySelector('#ntGlobalSearchInput');
    let debounceTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const val = searchInput.value;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          callbacks.onQueryChange(val);
        }, 150);
      });
    }

    const clearBtn = container.querySelector('#ntClearSearchBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        callbacks.onQueryChange('');
      });
    }

    const toggleBtn = container.querySelector('#ntToggleFiltersBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => callbacks.onToggleFiltersPanel());
    }

    const subSel = container.querySelector('#ntFilterSubjectSelect');
    if (subSel) {
      subSel.addEventListener('change', () => callbacks.onFilterChange({ subjectOverride: subSel.value }));
    }

    const srcSel = container.querySelector('#ntFilterSourceSelect');
    if (srcSel) {
      srcSel.addEventListener('change', () => callbacks.onFilterChange({ source: srcSel.value }));
    }

    const fromEl = container.querySelector('#ntFilterDateFrom');
    if (fromEl) {
      fromEl.addEventListener('change', () => callbacks.onFilterChange({ dateFrom: fromEl.value }));
    }

    const toEl = container.querySelector('#ntFilterDateTo');
    if (toEl) {
      toEl.addEventListener('change', () => callbacks.onFilterChange({ dateTo: toEl.value }));
    }

    const sortEl = container.querySelector('#ntSortSelect');
    if (sortEl) {
      sortEl.addEventListener('change', () => callbacks.onFilterChange({ sortBy: sortEl.value }));
    }

    const addTagSel = container.querySelector('#ntAddTagFilterSelect');
    if (addTagSel) {
      addTagSel.addEventListener('change', () => {
        if (addTagSel.value) {
          callbacks.onAddTagFilter(addTagSel.value);
        }
      });
    }

    container.querySelectorAll('[data-remove-filter-tag]').forEach((b) => {
      b.addEventListener('click', () => callbacks.onRemoveTagFilter(b.getAttribute('data-remove-filter-tag')));
    });

    const logicBtn = container.querySelector('#ntTagLogicToggle');
    if (logicBtn) {
      logicBtn.addEventListener('click', () => {
        callbacks.onFilterChange({ tagMode: f.tagMode === 'AND' ? 'OR' : 'AND' });
      });
    }

    const resetBtn = container.querySelector('#ntResetAllFiltersBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => callbacks.onResetFilters());
    }
  }

  // Updates dynamic pieces (tag chips & counts) without destroying focus in #ntGlobalSearchInput
  function syncDynamicParts(container, state, callbacks) {
    if (!container) return;
    const input = container.querySelector('#ntGlobalSearchInput');
    if (input && document.activeElement === input) {
      return; // Keep search typing smooth and uninterrupted
    }
    renderSearchBar(container, state, callbacks);
  }

  window.NotesModules.SearchBar = {
    render: renderSearchBar,
    sync: syncDynamicParts
  };
})();
