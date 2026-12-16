/**
 * MARKDOWN PARSER, HIGHLIGHTER & FORMATTING HELPERS
 * Supports headings, bold, italic, inline code, links, bullet/numbered lists,
 * tables, blockquotes, horizontal rules, and :::mnemonic ... ::: blocks.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function getSearchTokens(query) {
    if (!query || !query.trim()) return [];
    return Array.from(new Set(query.trim().split(/\s+/).filter(Boolean)));
  }

  function highlightText(text, query) {
    const raw = String(text || '');
    const tokens = getSearchTokens(query);
    if (tokens.length === 0) return escapeHtml(raw);

    const pattern = new RegExp(`(${tokens.map(escapeRegex).join('|')})`, 'gi');
    const parts = raw.split(pattern);
    return parts
      .map((part, idx) => (idx % 2 === 1 ? `<mark class="nt-hl">${escapeHtml(part)}</mark>` : escapeHtml(part)))
      .join('');
  }

  function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (/^(https?:\/\/|mailto:|\/)/i.test(trimmed)) {
      return trimmed;
    }
    return '#';
  }

  function renderInline(text) {
    let out = escapeHtml(text);

    // Inline code first
    const codeTokens = [];
    out = out.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `@@CODE_${idx}@@`;
    });

    // Links [text](url)
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawUrl) => {
      const safe = escapeHtml(sanitizeUrl(rawUrl));
      return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Bold **text** or __text__
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');

    // Italic *text* or _text_
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/(^|\s)_([^_]+)_/g, '$1<em>$2</em>');

    // Strikethrough ~~text~~
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');

    // Restore inline code
    out = out.replace(/@@CODE_(\d+)@@/g, (_, idx) => codeTokens[Number(idx)] || '');

    return out;
  }

  function isTableDivider(line) {
    return /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
  }

  function parseTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map((c) => c.trim());
  }

  function renderMarkdownBlocks(src) {
    const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (/^\s*```/.test(line)) {
        const codeLines = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) {
          codeLines.push(escapeHtml(lines[i]));
          i++;
        }
        i++; // skip closing fence
        html.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
        continue;
      }

      // Mnemonic / Trick block: :::mnemonic ... :::
      if (/^\s*:::mnemonic\b/i.test(line)) {
        const bodyLines = [];
        const inlineHeader = line.replace(/^\s*:::mnemonic\s*/i, '').trim();
        i++;
        while (i < lines.length && !/^\s*:::\s*$/.test(lines[i])) {
          bodyLines.push(lines[i]);
          i++;
        }
        if (i < lines.length && /^\s*:::\s*$/.test(lines[i])) i++;
        const innerHtml = renderMarkdownBlocks(bodyLines.join('\n'));
        html.push(
          `<div class="nt-mnemonic-box">` +
            `<div class="nt-mnemonic-head"><span>🧠</span><span>${escapeHtml(inlineHeader || 'Mnemonic / Memory Trick')}</span></div>` +
            `<div class="nt-mnemonic-body">${innerHtml || '<p><em>Empty mnemonic block</em></p>'}</div>` +
          `</div>`
        );
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
        html.push('<hr/>');
        i++;
        continue;
      }

      // Headings
      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        html.push(`<h${level}>${renderInline(hMatch[2].trim())}</h${level}>`);
        i++;
        continue;
      }

      // Markdown Table
      if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headers = parseTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(parseTableRow(lines[i]));
          i++;
        }
        let tableHtml = '<div class="nt-table-wrap"><table><thead><tr>';
        headers.forEach((h) => { tableHtml += `<th>${renderInline(h)}</th>`; });
        tableHtml += '</tr></thead><tbody>';
        rows.forEach((row) => {
          tableHtml += '<tr>';
          headers.forEach((_, idx) => {
            tableHtml += `<td>${renderInline(row[idx] || '')}</td>`;
          });
          tableHtml += '</tr>';
        });
        tableHtml += '</tbody></table></div>';
        html.push(tableHtml);
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        html.push(`<blockquote>${renderMarkdownBlocks(quoteLines.join('\n'))}</blockquote>`);
        continue;
      }

      // Unordered list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
          i++;
        }
        html.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
          i++;
        }
        html.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*```/.test(lines[i]) &&
        !/^\s*:::mnemonic\b/i.test(lines[i]) &&
        !/^\s*([-*_])\1{2,}\s*$/.test(lines[i])
      ) {
        if (lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
          break;
        }
        paraLines.push(renderInline(lines[i]));
        i++;
      }
      if (paraLines.length > 0) {
        html.push(`<p>${paraLines.join('<br/>')}</p>`);
      }
    }

    return html.join('\n');
  }

  function renderMarkdown(md) {
    if (!md || !md.trim()) {
      return '<p class="nt-preview-empty">Nothing written yet. Start typing in Edit mode or switch to Split view.</p>';
    }
    return renderMarkdownBlocks(md);
  }

  function stripMarkdown(md) {
    return String(md || '')
      .replace(/:::mnemonic\b/gi, '[Mnemonic]')
      .replace(/:::/g, '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_~>-]/g, ' ')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getWordCount(text) {
    const clean = stripMarkdown(text);
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
  }

  function buildSnippet(note, query) {
    const plain = stripMarkdown(note.content || '');
    if (!plain) return 'No content yet...';
    const tokens = getSearchTokens(query);
    if (tokens.length === 0) {
      return plain.length > 150 ? plain.slice(0, 147) + '...' : plain;
    }
    const lower = plain.toLowerCase();
    let bestIdx = -1;
    for (const tok of tokens) {
      const idx = lower.indexOf(tok.toLowerCase());
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
      }
    }
    if (bestIdx === -1) {
      return plain.length > 150 ? plain.slice(0, 147) + '...' : plain;
    }
    const start = Math.max(0, bestIdx - 45);
    const end = Math.min(plain.length, start + 150);
    let snippet = plain.slice(start, end);
    if (start > 0) snippet = '...' + snippet;
    if (end < plain.length) snippet += '...';
    return snippet;
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    const ts = new Date(iso).getTime();
    if (!Number.isFinite(ts)) return '';
    const diffSec = Math.floor((Date.now() - ts) / 1000);
    if (diffSec < 45) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return 'Yesterday';
    if (diffDay < 7) return `${diffDay}d ago`;
    return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatFullDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  window.NotesModules.Markdown = {
    escapeHtml,
    highlightText,
    renderMarkdown,
    stripMarkdown,
    getWordCount,
    buildSnippet,
    formatRelativeTime,
    formatFullDate
  };
})();
