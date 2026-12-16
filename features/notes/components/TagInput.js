/**
 * TAG INPUT & TAG MANAGER COMPONENT
 * Autocomplete tag input (Enter / comma to add, Backspace to pop),
 * quick suggested UPSC tags, and full Tag Management (rename, merge, delete, counts).
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  function getTagStats(notes, defaultTags) {
    const counts = {};
    (notes || []).forEach((n) => {
      (n.tags || []).forEach((t) => {
        counts[t] = (counts[t] || 0) + 1;
      });
    });
    const allKnown = new Set([...(defaultTags || []), ...Object.keys(counts)]);
    return {
      counts,
      allTags: Array.from(allKnown).sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || a.localeCompare(b))
    };
  }

  function renderTagInput(container, currentTags, allNotes, callbacks) {
    if (!container) return;
    const { escapeHtml } = window.NotesModules.Markdown;
    const { DEFAULT_SUGGESTED_TAGS } = window.NotesModules.Storage;
    const { allTags } = getTagStats(allNotes, DEFAULT_SUGGESTED_TAGS);
    const activeSet = new Set((currentTags || []).map((t) => t.toLowerCase()));

    const tagsHtml = (currentTags || [])
      .map(
        (t) =>
          `<span class="nt-tag-pill nt-tag-editable">#${escapeHtml(t)}<button type="button" data-del-tag="${escapeHtml(t)}" aria-label="Remove ${escapeHtml(t)}">×</button></span>`
      )
      .join('');

    const quickSuggestions = DEFAULT_SUGGESTED_TAGS.filter((t) => !activeSet.has(t.toLowerCase())).slice(0, 8);
    const quickHtml = quickSuggestions
      .map((t) => `<button type="button" class="nt-suggest-pill" data-quick-tag="${escapeHtml(t)}">+ ${escapeHtml(t)}</button>`)
      .join('');

    container.innerHTML = `
      <div class="nt-tag-input-root">
        <div class="nt-tag-box" id="ntTagBox">
          ${tagsHtml}
          <input type="text" id="ntTagTextInput" class="nt-tag-text" placeholder="Add tag (Enter or comma)..." autocomplete="off" />
        </div>
        <div class="nt-tag-dropdown" id="ntTagDropdown" style="display:none;"></div>
        ${quickHtml ? `<div class="nt-tag-quick-row"><span class="nt-quick-lbl">Suggested:</span>${quickHtml}</div>` : ''}
      </div>
    `;

    const inputEl = container.querySelector('#ntTagTextInput');
    const dropdownEl = container.querySelector('#ntTagDropdown');
    let selectedIdx = -1;

    function addTag(raw) {
      const clean = String(raw || '').trim().replace(/^#+/, '').replace(/,+$/, '').trim();
      if (!clean) return;
      if (activeSet.has(clean.toLowerCase())) {
        inputEl.value = '';
        hideDropdown();
        return;
      }
      const next = [...(currentTags || []), clean];
      callbacks.onChange(next);
    }

    function hideDropdown() {
      dropdownEl.style.display = 'none';
      selectedIdx = -1;
    }

    function showDropdown(filterText) {
      const q = String(filterText || '').trim().toLowerCase();
      const matches = allTags.filter(
        (t) => !activeSet.has(t.toLowerCase()) && (!q || t.toLowerCase().includes(q))
      ).slice(0, 10);

      if (matches.length === 0) {
        hideDropdown();
        return;
      }

      dropdownEl.innerHTML = matches
        .map(
          (t, i) =>
            `<button type="button" class="nt-tag-opt ${i === selectedIdx ? 'nt-focused' : ''}" data-pick-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
        )
        .join('');
      dropdownEl.style.display = 'block';

      dropdownEl.querySelectorAll('[data-pick-tag]').forEach((btn) => {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          addTag(btn.getAttribute('data-pick-tag'));
        });
      });
    }

    inputEl.addEventListener('focus', () => showDropdown(inputEl.value));
    inputEl.addEventListener('blur', () => setTimeout(hideDropdown, 140));

    inputEl.addEventListener('input', () => {
      const val = inputEl.value;
      if (val.includes(',')) {
        const parts = val.split(',').map((s) => s.trim()).filter(Boolean);
        if (parts.length > 0) {
          addTag(parts[0]);
          return;
        }
      }
      selectedIdx = -1;
      showDropdown(val);
    });

    inputEl.addEventListener('keydown', (e) => {
      const opts = dropdownEl.querySelectorAll('.nt-tag-opt');
      if (e.key === 'ArrowDown' && opts.length > 0) {
        e.preventDefault();
        selectedIdx = (selectedIdx + 1) % opts.length;
        showDropdown(inputEl.value);
        return;
      }
      if (e.key === 'ArrowUp' && opts.length > 0) {
        e.preventDefault();
        selectedIdx = (selectedIdx - 1 + opts.length) % opts.length;
        showDropdown(inputEl.value);
        return;
      }
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (selectedIdx >= 0 && opts[selectedIdx]) {
          addTag(opts[selectedIdx].getAttribute('data-pick-tag'));
        } else {
          addTag(inputEl.value);
        }
        return;
      }
      if (e.key === 'Backspace' && !inputEl.value && (currentTags || []).length > 0) {
        e.preventDefault();
        const next = currentTags.slice(0, -1);
        callbacks.onChange(next);
      }
      if (e.key === 'Escape') {
        hideDropdown();
      }
    });

    container.querySelectorAll('[data-del-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-del-tag');
        callbacks.onChange((currentTags || []).filter((t) => t !== target));
      });
    });

    container.querySelectorAll('[data-quick-tag]').forEach((btn) => {
      btn.addEventListener('click', () => addTag(btn.getAttribute('data-quick-tag')));
    });
  }

  function renderTagManagerModal(modalBody, state, callbacks) {
    if (!modalBody) return;
    const { escapeHtml } = window.NotesModules.Markdown;
    const { counts } = getTagStats(state.notes, []);
    const usedTags = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    let filterQuery = '';
    const checkedForMerge = new Set();

    function drawList() {
      const listEl = modalBody.querySelector('#ntTmList');
      const mergeBar = modalBody.querySelector('#ntTmMergeBar');
      if (!listEl) return;

      const filtered = usedTags.filter((t) => !filterQuery || t.toLowerCase().includes(filterQuery.toLowerCase()));
      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="nt-empty-mini">No tags found${filterQuery ? ' matching "' + escapeHtml(filterQuery) + '"' : ' yet. Add tags to any note to manage them here.'}</div>`;
      } else {
        listEl.innerHTML = filtered
          .map(
            (t) => `
            <div class="nt-tm-row">
              <label class="nt-tm-left">
                <input type="checkbox" class="nt-tm-cb" data-merge-tag="${escapeHtml(t)}" ${checkedForMerge.has(t) ? 'checked' : ''} />
                <button type="button" class="nt-tm-tag-link" data-filter-this-tag="${escapeHtml(t)}" title="Filter notes by #${escapeHtml(t)}">#${escapeHtml(t)}</button>
                <span class="nt-count-pill">${counts[t]} note${counts[t] === 1 ? '' : 's'}</span>
              </label>
              <div class="nt-tm-actions">
                <button type="button" class="nt-icon-sm" data-tm-rename="${escapeHtml(t)}" title="Rename tag">Rename</button>
                <button type="button" class="nt-icon-sm nt-danger" data-tm-delete="${escapeHtml(t)}" title="Delete tag from all notes">Delete</button>
              </div>
            </div>
          `
          )
          .join('');
      }

      if (mergeBar) {
        mergeBar.style.display = checkedForMerge.size >= 2 ? 'flex' : 'none';
        const cntEl = mergeBar.querySelector('#ntTmMergeCount');
        if (cntEl) cntEl.textContent = `${checkedForMerge.size} tags selected`;
      }

      listEl.querySelectorAll('.nt-tm-cb').forEach((cb) => {
        cb.addEventListener('change', () => {
          const tg = cb.getAttribute('data-merge-tag');
          if (cb.checked) checkedForMerge.add(tg);
          else checkedForMerge.delete(tg);
          if (mergeBar) {
            mergeBar.style.display = checkedForMerge.size >= 2 ? 'flex' : 'none';
            const cntEl = mergeBar.querySelector('#ntTmMergeCount');
            if (cntEl) cntEl.textContent = `${checkedForMerge.size} tags selected`;
          }
        });
      });

      listEl.querySelectorAll('[data-filter-this-tag]').forEach((b) => {
        b.addEventListener('click', () => callbacks.onFilterByTag(b.getAttribute('data-filter-this-tag')));
      });

      listEl.querySelectorAll('[data-tm-rename]').forEach((b) => {
        b.addEventListener('click', () => callbacks.onRenameTag(b.getAttribute('data-tm-rename')));
      });

      listEl.querySelectorAll('[data-tm-delete]').forEach((b) => {
        b.addEventListener('click', () => callbacks.onDeleteTag(b.getAttribute('data-tm-delete')));
      });
    }

    modalBody.innerHTML = `
      <div class="nt-tm-top">
        <input type="search" id="ntTmSearch" class="nt-input" placeholder="Search tags..." />
        <span class="nt-tm-total">${usedTags.length} tag${usedTags.length === 1 ? '' : 's'} in use</span>
      </div>
      <div class="nt-tm-merge-bar" id="ntTmMergeBar" style="display:none;">
        <span id="ntTmMergeCount">0 tags selected</span>
        <input type="text" id="ntTmMergeTarget" class="nt-input" placeholder="Merge into tag name..." />
        <button type="button" id="ntTmMergeBtn" class="nt-btn nt-btn-primary">Merge Selected</button>
      </div>
      <div class="nt-tm-list" id="ntTmList"></div>
    `;

    modalBody.querySelector('#ntTmSearch').addEventListener('input', (e) => {
      filterQuery = e.target.value;
      drawList();
    });

    modalBody.querySelector('#ntTmMergeBtn').addEventListener('click', () => {
      const target = modalBody.querySelector('#ntTmMergeTarget').value.trim();
      if (!target) {
        alert('Enter the target tag name to merge into.');
        return;
      }
      callbacks.onMergeTags(Array.from(checkedForMerge), target);
    });

    drawList();
  }

  window.NotesModules.TagInput = {
    render: renderTagInput,
    renderManagerModal: renderTagManagerModal,
    getTagStats
  };
})();
