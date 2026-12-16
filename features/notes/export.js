/**
 * EXPORT UTILITIES — Markdown (.md) & PDF (.pdf)
 * Supports exporting a single note or an entire subject/view.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  const JSPDF_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (window.jspdf && window.jspdf.jsPDF) return resolve();
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Failed to load PDF library')));
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load PDF library'));
      document.head.appendChild(s);
    });
  }

  function safeFilename(name) {
    return String(name || 'UPSC_Notes')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'UPSC_Notes';
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function noteToMarkdown(note) {
    const lines = [];
    lines.push(`# ${note.title || 'Untitled Note'}`);
    lines.push('');
    const loc = note.subSubject ? `${note.subject} > ${note.subSubject}` : note.subject;
    lines.push(`- **Subject:** ${loc}`);
    if (note.source) lines.push(`- **Source:** ${note.source}`);
    if (note.tags && note.tags.length > 0) lines.push(`- **Tags:** ${note.tags.map((t) => `#${t}`).join(', ')}`);
    const flags = [];
    if (note.pinned) flags.push('Pinned');
    if (note.reviseLater) flags.push('Revise Later');
    if (note.mistake) flags.push('Mock Mistake');
    if (flags.length > 0) lines.push(`- **Flags:** ${flags.join(' | ')}`);
    lines.push(`- **Created:** ${new Date(note.createdAt).toLocaleString('en-IN')}`);
    lines.push(`- **Updated:** ${new Date(note.updatedAt).toLocaleString('en-IN')}`);
    lines.push('');
    lines.push(note.content || '');
    lines.push('');
    return lines.join('\n');
  }

  function exportNotesAsMarkdown(notes, titleLabel) {
    if (!notes || notes.length === 0) return false;
    const header = notes.length > 1
      ? `# ${titleLabel || 'UPSC Prelims Notes'}\n\n*Exported on ${new Date().toLocaleString('en-IN')} (${notes.length} notes)*\n\n---\n\n`
      : '';
    const body = notes.map(noteToMarkdown).join('\n---\n\n');
    const fname = `${safeFilename(titleLabel || (notes[0] && notes[0].title) || 'UPSC_Notes')}.md`;
    downloadBlob(header + body, fname, 'text/markdown;charset=utf-8');
    return true;
  }

  function cleanPdfText(str) {
    return String(str || '')
      .replace(/[^\x20-\x7E\n\t]/g, (ch) => {
        if (ch === '–' || ch === '—') return '-';
        if (ch === '’' || ch === '‘') return "'";
        if (ch === '“' || ch === '”') return '"';
        if (ch === '•') return '*';
        if (ch === '→') return '->';
        return ' ';
      });
  }

  async function exportNotesAsPDF(notes, titleLabel) {
    if (!notes || notes.length === 0) return false;
    try {
      await loadScriptOnce(JSPDF_CDN);
      if (!window.jspdf || !window.jspdf.jsPDF) {
        throw new Error('jsPDF unavailable');
      }
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const marginX = 42;
      const maxW = pageW - marginX * 2;
      let y = 48;

      function ensurePage(needed = 24) {
        if (y + needed > pageH - 42) {
          doc.addPage();
          y = 48;
        }
      }

      // Cover / Header Banner
      doc.setFillColor(37, 99, 235);
      doc.roundedRect(marginX, y, maxW, 44, 6, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(255, 255, 255);
      doc.text(cleanPdfText(titleLabel || 'UPSC Prelims GS Notes'), marginX + 14, y + 20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(219, 234, 254);
      doc.text(`Saankalp Notes Vault  |  ${notes.length} note${notes.length === 1 ? '' : 's'}  |  ${new Date().toLocaleDateString('en-IN')}`, marginX + 14, y + 34);
      y += 62;

      notes.forEach((note, nIdx) => {
        ensurePage(64);
        if (nIdx > 0) {
          doc.setDrawColor(226, 232, 240);
          doc.line(marginX, y - 6, pageW - marginX, y - 6);
          y += 8;
        }

        // Note Title
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.setTextColor(15, 23, 42);
        const titleLines = doc.splitTextToSize(cleanPdfText(note.title || 'Untitled Note'), maxW);
        titleLines.forEach((tl) => {
          ensurePage(18);
          doc.text(tl, marginX, y);
          y += 16;
        });

        // Metadata line
        const loc = note.subSubject ? `${note.subject} > ${note.subSubject}` : note.subject;
        const metaParts = [loc];
        if (note.source) metaParts.push(`Source: ${note.source}`);
        if (note.tags && note.tags.length > 0) metaParts.push(`Tags: ${note.tags.join(', ')}`);
        if (note.pinned) metaParts.push('[Pinned]');
        if (note.reviseLater) metaParts.push('[Revise]');
        if (note.mistake) metaParts.push('[Mistake]');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        const metaLines = doc.splitTextToSize(cleanPdfText(metaParts.join('  |  ')), maxW);
        metaLines.forEach((ml) => {
          ensurePage(12);
          doc.text(ml, marginX, y);
          y += 12;
        });
        y += 6;

        // Parse content lines including :::mnemonic blocks
        const rawLines = String(note.content || '').replace(/\r\n/g, '\n').split('\n');
        let inMnemonic = false;
        let mnemonicBuf = [];

        const flushMnemonic = () => {
          if (mnemonicBuf.length === 0) return;
          const mText = cleanPdfText(mnemonicBuf.join('\n').trim());
          const mLines = doc.splitTextToSize(mText || '(Mnemonic)', maxW - 22);
          const boxH = 22 + mLines.length * 13;
          ensurePage(Math.min(boxH, 160));
          doc.setFillColor(255, 251, 235);
          doc.setDrawColor(253, 230, 138);
          doc.roundedRect(marginX, y, maxW, boxH, 4, 4, 'FD');
          doc.setFillColor(217, 119, 6);
          doc.rect(marginX, y, 4, boxH, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(180, 83, 9);
          doc.text('MNEMONIC / MEMORY TRICK', marginX + 12, y + 14);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(69, 26, 3);
          mLines.forEach((ml, idx) => {
            doc.text(ml, marginX + 12, y + 28 + idx * 13);
          });
          y += boxH + 8;
          mnemonicBuf = [];
        };

        rawLines.forEach((line) => {
          if (/^\s*:::mnemonic\b/i.test(line)) {
            inMnemonic = true;
            mnemonicBuf = [];
            return;
          }
          if (inMnemonic) {
            if (/^\s*:::\s*$/.test(line)) {
              inMnemonic = false;
              flushMnemonic();
            } else {
              mnemonicBuf.push(line);
            }
            return;
          }

          const trimmed = line.trim();
          if (!trimmed) {
            y += 6;
            return;
          }

          const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
          if (hMatch) {
            ensurePage(18);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(Math.max(10.5, 13 - hMatch[1].length));
            doc.setTextColor(30, 64, 175);
            const hl = doc.splitTextToSize(cleanPdfText(hMatch[2].replace(/\*\*/g, '')), maxW);
            hl.forEach((l) => {
              ensurePage(15);
              doc.text(l, marginX, y);
              y += 14;
            });
            return;
          }

          const cleanLine = cleanPdfText(
            trimmed
              .replace(/\*\*([^*]+)\*\*/g, '$1')
              .replace(/\*([^*]+)\*/g, '$1')
              .replace(/`([^`]+)`/g, '$1')
              .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
          );
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10);
          doc.setTextColor(30, 41, 59);
          const wrapped = doc.splitTextToSize(cleanLine, maxW);
          wrapped.forEach((wl) => {
            ensurePage(14);
            doc.text(wl, marginX, y);
            y += 13.5;
          });
        });

        if (inMnemonic) flushMnemonic();
        y += 14;
      });

      const totalPages = doc.internal.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 20, { align: 'right' });
      }

      doc.save(`${safeFilename(titleLabel || 'UPSC_Notes')}.pdf`);
      return true;
    } catch (err) {
      // Offline / CDN fallback: open formatted printable view
      const md = window.NotesModules.Markdown;
      const win = window.open('', '_blank');
      if (!win) return false;
      const htmlContent = notes
        .map((n) => {
          const loc = n.subSubject ? `${n.subject} > ${n.subSubject}` : n.subject;
          return `
            <article class="print-note">
              <h2>${md.escapeHtml(n.title || 'Untitled Note')}</h2>
              <div class="meta">${md.escapeHtml(loc)}${n.source ? ' • Source: ' + md.escapeHtml(n.source) : ''}</div>
              <div class="body">${md.renderMarkdown(n.content)}</div>
            </article>
          `;
        })
        .join('<hr/>');
      win.document.write(`<!DOCTYPE html><html><head><title>${md.escapeHtml(titleLabel || 'UPSC Notes')}</title>
        <style>
          body{font-family:system-ui,sans-serif;max-width:800px;margin:32px auto;color:#0f172a;line-height:1.6;}
          .meta{font-size:12px;color:#475569;margin-bottom:12px;}
          .nt-mnemonic-box{background:#fffbeb;border-left:4px solid #d97706;padding:10px 14px;border-radius:6px;margin:10px 0;}
          .nt-mnemonic-head{font-weight:700;color:#b45309;font-size:12px;margin-bottom:4px;}
          table{border-collapse:collapse;width:100%;margin:10px 0;}
          th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:13px;}
          hr{border:none;border-top:1px dashed #cbd5e1;margin:24px 0;}
        </style></head><body><h1>${md.escapeHtml(titleLabel || 'UPSC Prelims Notes')}</h1>${htmlContent}</body></html>`);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
      return true;
    }
  }

  window.NotesModules.Export = {
    downloadBlob,
    exportNotesAsMarkdown,
    exportNotesAsPDF
  };
})();
