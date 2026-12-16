/**
 * Vercel Serverless Function: /api/notes
 * Persists UPSC Prelims Notes & custom subjects to Supabase Free Tier (when configured)
 * using zero external dependencies (native fetch).
 * Gracefully returns { configured: false, mode: 'local-only' } when env vars are unset
 * so client localStorage + JSON backup always works seamlessly.
 */

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key };
}

function normalizeUserKey(raw) {
  const clean = String(raw || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.slice(0, 64) || 'default';
}

function toMs(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  const parsed = new Date(val).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapRowToNote(row) {
  return {
    id: row.id,
    title: row.title || '',
    content: row.content || '',
    subject: row.subject || 'History',
    subSubject: row.sub_subject || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    source: row.source || '',
    pinned: !!row.pinned,
    reviseLater: !!row.revise_later,
    mistake: !!row.mistake,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString()
  };
}

function mapNoteToRow(note, userKey) {
  return {
    id: String(note.id),
    user_key: userKey,
    title: String(note.title || ''),
    content: String(note.content || ''),
    subject: String(note.subject || 'History'),
    sub_subject: String(note.subSubject || ''),
    tags: Array.isArray(note.tags) ? note.tags.map(String) : [],
    source: String(note.source || ''),
    pinned: !!note.pinned,
    revise_later: !!note.reviseLater,
    mistake: !!note.mistake,
    created_at: note.createdAt || new Date().toISOString(),
    updated_at: note.updatedAt || new Date().toISOString()
  };
}

async function sbFetch(cfg, path, options = {}) {
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...options,
    headers
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Supabase HTTP ${res.status}: ${errText}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function mergeNoteArrays(existingNotes, incomingNotes, deletedSet) {
  const map = new Map();
  (existingNotes || []).forEach((n) => {
    if (n && n.id && !deletedSet.has(n.id)) map.set(n.id, n);
  });
  (incomingNotes || []).forEach((n) => {
    if (!n || !n.id || deletedSet.has(n.id)) return;
    const prev = map.get(n.id);
    if (!prev) {
      map.set(n.id, n);
    } else {
      map.set(n.id, toMs(n.updatedAt) >= toMs(prev.updatedAt) ? { ...prev, ...n } : { ...n, ...prev });
    }
  });
  return Array.from(map.values());
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const cfg = getSupabaseConfig();
  if (!cfg) {
    return res.status(200).json({
      ok: true,
      configured: false,
      mode: 'local-only',
      notes: [],
      subjects: null,
      deletedIds: [],
      updatedAt: 0
    });
  }

  try {
    const queryUser = (req.query && req.query.userKey) || '';
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userKey = normalizeUserKey(body.userKey || queryUser || 'default');

    if (req.method === 'GET') {
      const [noteRows, metaRows] = await Promise.all([
        sbFetch(cfg, `prelims_notes?user_key=eq.${encodeURIComponent(userKey)}&select=*&order=updated_at.desc`),
        sbFetch(cfg, `prelims_note_meta?user_key=eq.${encodeURIComponent(userKey)}&select=*`)
      ]);
      const meta = Array.isArray(metaRows) && metaRows[0] ? metaRows[0] : null;
      const deletedIds = meta && Array.isArray(meta.deleted_ids) ? meta.deleted_ids : [];
      const deletedSet = new Set(deletedIds);
      const notes = (Array.isArray(noteRows) ? noteRows : [])
        .map(mapRowToNote)
        .filter((n) => !deletedSet.has(n.id));

      return res.status(200).json({
        ok: true,
        configured: true,
        mode: 'supabase',
        notes,
        subjects: meta && Array.isArray(meta.subjects) ? meta.subjects : null,
        subjectsUpdatedAt: meta ? toMs(meta.subjects_updated_at) : 0,
        deletedIds,
        updatedAt: Date.now()
      });
    }

    if (req.method === 'POST') {
      const [existingRows, metaRows] = await Promise.all([
        sbFetch(cfg, `prelims_notes?user_key=eq.${encodeURIComponent(userKey)}&select=*`),
        sbFetch(cfg, `prelims_note_meta?user_key=eq.${encodeURIComponent(userKey)}&select=*`)
      ]);

      const meta = Array.isArray(metaRows) && metaRows[0] ? metaRows[0] : null;
      const mergedDeletedSet = new Set([
        ...(meta && Array.isArray(meta.deleted_ids) ? meta.deleted_ids : []),
        ...(Array.isArray(body.deletedIds) ? body.deletedIds : [])
      ]);

      const existingNotes = (Array.isArray(existingRows) ? existingRows : []).map(mapRowToNote);
      const incomingNotes = Array.isArray(body.notes) ? body.notes : [];
      const mergedNotes = mergeNoteArrays(existingNotes, incomingNotes, mergedDeletedSet);

      // Determine notes to upsert (only those present in incoming or updated)
      const incomingIds = new Set(incomingNotes.map((n) => n && n.id).filter(Boolean));
      const toUpsert = mergedNotes
        .filter((n) => incomingIds.has(n.id))
        .map((n) => mapNoteToRow(n, userKey));

      if (toUpsert.length > 0) {
        // Chunk upserts in batches of 200 to stay fast and safe for 1000+ notes
        for (let i = 0; i < toUpsert.length; i += 200) {
          const chunk = toUpsert.slice(i, i + 200);
          await sbFetch(cfg, 'prelims_notes?on_conflict=id', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify(chunk)
          });
        }
      }

      // Delete tombstoned rows from Supabase table if any
      const toDelete = Array.from(mergedDeletedSet).filter((id) =>
        existingNotes.some((n) => n.id === id)
      );
      if (toDelete.length > 0) {
        const inFilter = toDelete.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
        await sbFetch(cfg, `prelims_notes?user_key=eq.${encodeURIComponent(userKey)}&id=in.(${encodeURIComponent(inFilter)})`, {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' }
        });
      }

      // Merge subjects by subjectsUpdatedAt
      const existingSubTime = meta ? toMs(meta.subjects_updated_at) : 0;
      const incomingSubTime = toMs(body.subjectsUpdatedAt);
      let finalSubjects = meta && Array.isArray(meta.subjects) ? meta.subjects : null;
      let finalSubTime = existingSubTime;
      if (Array.isArray(body.subjects) && (incomingSubTime >= existingSubTime || !finalSubjects)) {
        finalSubjects = body.subjects;
        finalSubTime = incomingSubTime || Date.now();
      }

      const deletedArr = Array.from(mergedDeletedSet);
      await sbFetch(cfg, 'prelims_note_meta?on_conflict=user_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify([{
          user_key: userKey,
          subjects: finalSubjects,
          subjects_updated_at: finalSubTime || Date.now(),
          deleted_ids: deletedArr,
          updated_at: new Date().toISOString()
        }])
      });

      return res.status(200).json({
        ok: true,
        configured: true,
        mode: 'supabase',
        notes: mergedNotes,
        subjects: finalSubjects,
        subjectsUpdatedAt: finalSubTime,
        deletedIds: deletedArr,
        updatedAt: Date.now()
      });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    console.error('[api/notes error]', err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
};
