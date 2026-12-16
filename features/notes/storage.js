/**
 * STORAGE & SYNC LAYER — UPSC Prelims GS Notes
 * Local-first persistence (localStorage) + incremental cloud sync (/api/notes -> Supabase or local JSON file)
 * + full JSON Export/Import backup.
 */
(function () {
  'use strict';

  window.NotesModules = window.NotesModules || {};

  const LS_NOTES_KEY = 'PRELIMS_NOTES_V1';
  const LS_SUBJECTS_KEY = 'PRELIMS_NOTE_SUBJECTS_V1';
  const LS_SUB_TIME_KEY = 'PRELIMS_NOTE_SUBJECTS_TS_V1';
  const LS_DELETED_KEY = 'PRELIMS_NOTE_DELETED_V1';
  const LS_THEME_KEY = 'PRELIMS_NOTES_THEME_V1';
  const LS_USER_KEY = 'PRELIMS_NOTES_USER_KEY_V1';
  const API_URL = '/api/notes';

  const DEFAULT_SUBJECTS = [
    {
      id: 'sub_history',
      name: 'History',
      subSubjects: ['Ancient India', 'Medieval India', 'Modern India (incl. Freedom Struggle)']
    },
    {
      id: 'sub_art_culture',
      name: 'Art & Culture',
      subSubjects: []
    },
    {
      id: 'sub_geography',
      name: 'Geography',
      subSubjects: ['Physical Geography', 'Indian Geography', 'World Geography']
    },
    {
      id: 'sub_polity',
      name: 'Polity & Governance',
      subSubjects: []
    },
    {
      id: 'sub_economy',
      name: 'Economy',
      subSubjects: []
    },
    {
      id: 'sub_environment',
      name: 'Environment & Ecology (incl. Biodiversity, Climate Change)',
      subSubjects: []
    },
    {
      id: 'sub_snt',
      name: 'Science & Technology',
      subSubjects: []
    },
    {
      id: 'sub_ir',
      name: 'International Relations',
      subSubjects: []
    },
    {
      id: 'sub_ca',
      name: 'Current Affairs',
      subSubjects: ['Dec 2026']
    },
    {
      id: 'sub_pyq',
      name: 'PYQ Notes',
      subSubjects: []
    },
    {
      id: 'sub_static',
      name: 'Static Facts & Maps',
      subSubjects: []
    }
  ];

  const DEFAULT_SUGGESTED_TAGS = [
    'PYQ',
    'Revise',
    'Facts',
    'Static',
    'Current Affairs',
    'Confusing',
    'Map',
    'Mnemonic',
    'Scheme',
    'Report/Index'
  ];

  const DEFAULT_SOURCES = [
    'NCERT',
    'Laxmikanth',
    'PMF IAS',
    'Newspaper',
    'Test Series',
    'Spectrum',
    'Shankar IAS',
    'Vision IAS',
    'Economic Survey',
    'PYQ'
  ];

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_SUBJECTS));
  }

  function generateId(prefix = 'nt') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function toMs(val) {
    if (!val) return 0;
    if (typeof val === 'number') return val;
    const t = new Date(val).getTime();
    return Number.isFinite(t) ? t : 0;
  }

  function normalizeNote(raw) {
    const now = new Date().toISOString();
    return {
      id: String(raw && raw.id ? raw.id : generateId('nt')),
      title: String((raw && raw.title) || ''),
      content: String((raw && raw.content) || ''),
      subject: String((raw && raw.subject) || 'History'),
      subSubject: String((raw && raw.subSubject) || ''),
      tags: Array.isArray(raw && raw.tags)
        ? Array.from(new Set(raw.tags.map((t) => String(t).trim()).filter(Boolean)))
        : [],
      source: String((raw && raw.source) || ''),
      pinned: Boolean(raw && raw.pinned),
      reviseLater: Boolean(raw && raw.reviseLater),
      mistake: Boolean(raw && raw.mistake),
      createdAt: (raw && raw.createdAt) || now,
      updatedAt: (raw && raw.updatedAt) || (raw && raw.createdAt) || now
    };
  }

  function getUserKey() {
    try {
      const k = localStorage.getItem(LS_USER_KEY);
      return (k && k.trim()) ? k.trim() : 'default';
    } catch (e) {
      return 'default';
    }
  }

  function setUserKey(key) {
    const clean = String(key || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
    try {
      localStorage.setItem(LS_USER_KEY, clean);
    } catch (e) {}
    return clean;
  }

  function loadTheme() {
    try {
      return localStorage.getItem(LS_THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch (e) {
      return 'light';
    }
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(LS_THEME_KEY, theme === 'dark' ? 'dark' : 'light');
    } catch (e) {}
  }

  function loadLocalData() {
    let notes = [];
    let subjects = cloneDefaults();
    let subjectsUpdatedAt = 0;
    let deletedIds = [];

    try {
      const delRaw = localStorage.getItem(LS_DELETED_KEY);
      if (delRaw) {
        const parsedDel = JSON.parse(delRaw);
        if (Array.isArray(parsedDel)) deletedIds = parsedDel;
      }
    } catch (e) {}

    const delSet = new Set(deletedIds);

    try {
      const notesRaw = localStorage.getItem(LS_NOTES_KEY);
      if (notesRaw) {
        const parsedNotes = JSON.parse(notesRaw);
        if (Array.isArray(parsedNotes)) {
          notes = parsedNotes.filter((n) => n && n.id && !delSet.has(n.id)).map(normalizeNote);
        }
      }
    } catch (e) {}

    try {
      const subRaw = localStorage.getItem(LS_SUBJECTS_KEY);
      if (subRaw) {
        const parsedSub = JSON.parse(subRaw);
        if (Array.isArray(parsedSub) && parsedSub.length > 0) {
          subjects = parsedSub.map((s) => ({
            id: s.id || generateId('sub'),
            name: String(s.name || 'Untitled Subject'),
            subSubjects: Array.isArray(s.subSubjects) ? s.subSubjects.map(String) : []
          }));
        }
      }
      const ts = parseInt(localStorage.getItem(LS_SUB_TIME_KEY) || '0', 10);
      if (Number.isFinite(ts)) subjectsUpdatedAt = ts;
    } catch (e) {}

    return { notes, subjects, subjectsUpdatedAt, deletedIds };
  }

  function saveLocalNotes(notes) {
    try {
      localStorage.setItem(LS_NOTES_KEY, JSON.stringify(notes));
      return true;
    } catch (e) {
      return false;
    }
  }

  function saveLocalSubjects(subjects, ts) {
    try {
      localStorage.setItem(LS_SUBJECTS_KEY, JSON.stringify(subjects));
      localStorage.setItem(LS_SUB_TIME_KEY, String(ts || Date.now()));
      return true;
    } catch (e) {
      return false;
    }
  }

  function saveLocalDeletedIds(deletedIds) {
    try {
      localStorage.setItem(LS_DELETED_KEY, JSON.stringify(Array.from(new Set(deletedIds))));
    } catch (e) {}
  }

  function mergeNotes(localNotes, remoteNotes, deletedIds) {
    const delSet = new Set(deletedIds || []);
    const map = new Map();
    (localNotes || []).forEach((n) => {
      if (n && n.id && !delSet.has(n.id)) map.set(n.id, normalizeNote(n));
    });
    (remoteNotes || []).forEach((n) => {
      if (!n || !n.id || delSet.has(n.id)) return;
      const incoming = normalizeNote(n);
      const existing = map.get(incoming.id);
      if (!existing) {
        map.set(incoming.id, incoming);
      } else {
        map.set(
          incoming.id,
          toMs(incoming.updatedAt) >= toMs(existing.updatedAt) ? incoming : existing
        );
      }
    });
    return Array.from(map.values());
  }

  async function pullFromCloud(userKey) {
    const res = await fetch(`${API_URL}?userKey=${encodeURIComponent(userKey || getUserKey())}`, {
      method: 'GET'
    });
    if (!res.ok) throw new Error(`Sync GET failed (${res.status})`);
    return res.json();
  }

  async function pushToCloud({ userKey, notes, subjects, subjectsUpdatedAt, deletedIds }) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userKey: userKey || getUserKey(),
        notes: notes || [],
        subjects,
        subjectsUpdatedAt,
        deletedIds: deletedIds || []
      })
    });
    if (!res.ok) throw new Error(`Sync POST failed (${res.status})`);
    return res.json();
  }

  function createBackupPayload(notes, subjects) {
    return JSON.stringify(
      {
        app: 'Saankalp-Prelims-Notes',
        version: 1,
        exportedAt: new Date().toISOString(),
        subjects,
        notes
      },
      null,
      2
    );
  }

  function parseBackupPayload(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid JSON backup structure.');
    }
    const rawNotes = Array.isArray(parsed) ? parsed : parsed.notes;
    if (!Array.isArray(rawNotes)) {
      throw new Error('Backup JSON must contain a "notes" array.');
    }
    const notes = rawNotes.map(normalizeNote);
    const subjects = Array.isArray(parsed.subjects) && parsed.subjects.length > 0
      ? parsed.subjects.map((s) => ({
          id: s.id || generateId('sub'),
          name: String(s.name || 'Untitled Subject'),
          subSubjects: Array.isArray(s.subSubjects) ? s.subSubjects.map(String) : []
        }))
      : null;
    return { notes, subjects };
  }

  window.NotesModules.Storage = {
    DEFAULT_SUBJECTS,
    DEFAULT_SUGGESTED_TAGS,
    DEFAULT_SOURCES,
    generateId,
    normalizeNote,
    getUserKey,
    setUserKey,
    loadTheme,
    saveTheme,
    loadLocalData,
    saveLocalNotes,
    saveLocalSubjects,
    saveLocalDeletedIds,
    mergeNotes,
    pullFromCloud,
    pushToCloud,
    createBackupPayload,
    parseBackupPayload
  };
})();
