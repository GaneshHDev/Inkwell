"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { AppData, Cipher, DayActivity, Folder, MoodId, Note, Settings, Template, Vault } from "./types";
import { dayKey, deriveMeta, uid } from "./utils";

export const defaultSettings: Settings = { widgetCorner: "top-right", sidebarCollapsed: false };

export const emptyData = (): AppData => ({
  version: 2,
  folders: [],
  notes: [],
  settings: defaultSettings,
  vault: null,
  activity: {},
  templates: [],
  profileRev: 0,
  tombstones: {},
});

/** Records arriving from the cloud. Applied as-is, without bumping local revs. */
export interface RemoteChanges {
  notes?: Note[];
  folders?: Folder[];
  deletedIds?: { id: string; at: number }[];
  profile?: {
    settings: Settings;
    vault: Vault | null;
    activity: Record<string, DayActivity>;
    templates?: Template[];
    rev: number;
  };
}

type Action =
  | { type: "load"; data: AppData }
  | { type: "createFolder"; folder: Folder }
  | { type: "renameFolder"; id: string; name: string }
  | { type: "deleteFolder"; id: string }
  | { type: "moveFolder"; id: string; parentId: string | null }
  | { type: "createNote"; note: Note }
  | { type: "updateNote"; id: string; content: string }
  | { type: "updateLocked"; id: string; cipher: Cipher; wordCount: number }
  | { type: "lockNote"; id: string; cipher: Cipher }
  | { type: "unlockNote"; id: string; content: string }
  | { type: "patchNote"; id: string; patch: Partial<Pick<Note, "hidden" | "mood" | "folderId">> }
  | { type: "deleteNote"; id: string }
  | { type: "restoreNote"; note: Note }
  | { type: "settings"; patch: Partial<Settings> }
  | { type: "setVault"; vault: Vault | null }
  | { type: "saveTemplate"; template: Template }
  | { type: "deleteTemplate"; id: string }
  | { type: "merge"; changes: RemoteChanges };

/** True if `id` is `ancestorId` or nested anywhere beneath it. */
export function isDescendant(folders: Folder[], id: string | null, ancestorId: string): boolean {
  let cur = id;
  const guard = new Set<string>();
  while (cur && !guard.has(cur)) {
    if (cur === ancestorId) return true;
    guard.add(cur);
    cur = folders.find((f) => f.id === cur)?.parentId ?? null;
  }
  return false;
}

/** Record writing for the streak heatmap: words added today and which entries were touched. */
function logActivity(activity: AppData["activity"], noteId: string, wordsAdded: number) {
  const k = dayKey(Date.now());
  const day = activity[k] || { words: 0, notes: [] };
  return {
    ...activity,
    [k]: {
      words: day.words + Math.max(0, wordsAdded),
      notes: day.notes.includes(noteId) ? day.notes : [...day.notes, noteId],
    },
  };
}

/** Union of two activity logs (max words, union of entries) so no device loses history. */
export function mergeActivity(a: AppData["activity"], b: AppData["activity"]) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    const cur = out[k];
    out[k] = cur
      ? { words: Math.max(cur.words, v.words), notes: Array.from(new Set([...cur.notes, ...v.notes])) }
      : v;
  }
  return out;
}

export function reducer(state: AppData, a: Action): AppData {
  const now = Date.now();
  const touchNote = (id: string, fn: (n: Note) => Note): AppData => ({
    ...state,
    notes: state.notes.map((n) => (n.id === id ? { ...fn(n), rev: now } : n)),
  });
  const touchFolder = (id: string, fn: (f: Folder) => Folder): AppData => ({
    ...state,
    folders: state.folders.map((f) => (f.id === id ? { ...fn(f), rev: now } : f)),
  });

  switch (a.type) {
    case "load":
      return a.data;

    case "createFolder":
      return { ...state, folders: [...state.folders, a.folder] };
    case "renameFolder":
      return touchFolder(a.id, (f) => ({ ...f, name: a.name.trim() || f.name }));
    case "deleteFolder": {
      const target = state.folders.find((f) => f.id === a.id);
      if (!target) return state;
      // Child folders and notes move up to the deleted folder's parent.
      return {
        ...state,
        folders: state.folders
          .filter((f) => f.id !== a.id)
          .map((f) => (f.parentId === a.id ? { ...f, parentId: target.parentId, rev: now } : f)),
        notes: state.notes.map((n) => (n.folderId === a.id ? { ...n, folderId: target.parentId, rev: now } : n)),
        tombstones: { ...state.tombstones, [a.id]: now },
      };
    }
    case "moveFolder":
      if (a.parentId && isDescendant(state.folders, a.parentId, a.id)) return state;
      return touchFolder(a.id, (f) => ({ ...f, parentId: a.parentId }));

    case "createNote":
      return { ...state, notes: [a.note, ...state.notes] };
    case "updateNote": {
      const n = state.notes.find((x) => x.id === a.id);
      if (!n || n.locked || n.content === a.content) return state;
      const meta = deriveMeta(a.content);
      return {
        ...touchNote(a.id, (x) => ({ ...x, content: a.content, ...meta, updatedAt: now })),
        activity: logActivity(state.activity, a.id, meta.wordCount - n.wordCount),
        profileRev: now,
      };
    }
    case "updateLocked": {
      const n = state.notes.find((x) => x.id === a.id);
      if (!n || !n.locked) return state;
      return {
        ...touchNote(a.id, (x) => ({ ...x, cipher: a.cipher, wordCount: a.wordCount, updatedAt: now })),
        activity: logActivity(state.activity, a.id, a.wordCount - n.wordCount),
        profileRev: now,
      };
    }
    case "lockNote":
      return touchNote(a.id, (n) => ({ ...n, locked: true, cipher: a.cipher, content: "", title: "", preview: "" }));
    case "unlockNote":
      return touchNote(a.id, (n) => ({ ...n, locked: false, cipher: null, content: a.content, ...deriveMeta(a.content) }));
    case "patchNote":
      return touchNote(a.id, (n) => ({ ...n, ...a.patch }));
    case "deleteNote":
      return {
        ...state,
        notes: state.notes.filter((n) => n.id !== a.id),
        tombstones: { ...state.tombstones, [a.id]: now },
      };
    case "restoreNote": {
      const tombstones = { ...state.tombstones };
      delete tombstones[a.note.id];
      return {
        ...state,
        notes: [{ ...a.note, rev: now }, ...state.notes.filter((n) => n.id !== a.note.id)],
        tombstones,
      };
    }

    case "settings":
      return { ...state, settings: { ...state.settings, ...a.patch }, profileRev: now };
    case "setVault":
      return { ...state, vault: a.vault, profileRev: now };
    case "saveTemplate": {
      const exists = state.templates.some((t) => t.id === a.template.id);
      return {
        ...state,
        templates: exists
          ? state.templates.map((t) => (t.id === a.template.id ? a.template : t))
          : [...state.templates, a.template],
        profileRev: now,
      };
    }
    case "deleteTemplate":
      return { ...state, templates: state.templates.filter((t) => t.id !== a.id), profileRev: now };

    case "merge": {
      const c = a.changes;
      let notes = state.notes;
      let folders = state.folders;
      const tombstones = { ...state.tombstones };
      for (const d of c.deletedIds || []) {
        notes = notes.filter((n) => n.id !== d.id);
        folders = folders.filter((f) => f.id !== d.id);
        tombstones[d.id] = Math.max(tombstones[d.id] || 0, d.at);
      }
      for (const rn of c.notes || []) {
        if (tombstones[rn.id] && tombstones[rn.id] >= rn.rev) continue;
        const i = notes.findIndex((n) => n.id === rn.id);
        if (i < 0) notes = [rn, ...notes];
        else if (rn.rev > notes[i].rev) notes = notes.map((n, j) => (j === i ? rn : n));
      }
      for (const rf of c.folders || []) {
        if (tombstones[rf.id] && tombstones[rf.id] >= rf.rev) continue;
        const i = folders.findIndex((f) => f.id === rf.id);
        if (i < 0) folders = [...folders, rf];
        else if (rf.rev > folders[i].rev) folders = folders.map((f, j) => (j === i ? rf : f));
      }
      let next: AppData = { ...state, notes, folders, tombstones };
      if (c.profile) {
        // Writing history from every device is combined; settings and vault take the newest copy.
        next = { ...next, activity: mergeActivity(state.activity, c.profile.activity) };
        if (c.profile.rev > state.profileRev) {
          next = {
            ...next,
            settings: { ...defaultSettings, ...c.profile.settings },
            vault: c.profile.vault,
            templates: c.profile.templates ?? next.templates,
            profileRev: c.profile.rev,
          };
        }
      }
      return next;
    }
  }
}

export function makeNote(content: string, folderId: string | null, createdAt: number): Note {
  return {
    id: uid(),
    folderId,
    content,
    ...deriveMeta(content),
    createdAt,
    updatedAt: createdAt,
    rev: createdAt,
    hidden: false,
    locked: false,
    cipher: null,
    mood: null,
  };
}

export const WELCOME_HTML =
  '<div>Welcome to Inkwell</div><div>A quiet place to write. Everything saves as you type, and each entry is stamped with the time you started it and the last time you touched it.</div><div><br></div><div>A few things to try:</div><ul class="checklist"><li data-checked="true">Open this entry</li><li>Give it a mood with the dot above the title</li><li>Drag the little clock to another corner</li><li>Lock an entry with a passphrase (⌘/Ctrl + L)</li><li>Check your writing streak in the sidebar</li></ul>';

/** Demo content for the local-only preview. */
function seed(): AppData {
  const now = Date.now();
  const mkF = (name: string, parentId: string | null): Folder => ({ id: uid(), name, parentId, createdAt: now, rev: now });
  const journal = mkF("Journal", null);
  const travel = mkF("Travel", journal.id);
  const ideas = mkF("Ideas", null);
  const day = 86400000;
  const notes: Note[] = [
    { ...makeNote(WELCOME_HTML, null, now - 60000), mood: "calm" },
    {
      ...makeNote(
        "<div>Slow Sunday</div><div>Woke up before the alarm for once. Made coffee, sat by the window and watched the street come alive. I want more mornings that start like this.</div>",
        journal.id,
        now - day - 3600000 * 2,
      ),
      mood: "grateful",
    },
    {
      ...makeNote(
        "<div>Lisbon, day two</div><div>Got lost in Alfama on purpose. Tiles everywhere, the smell of grilled sardines, and a tram that groaned up the hill like it had opinions.</div>",
        travel.id,
        now - 4 * day,
      ),
      mood: "happy",
    },
    {
      ...makeNote(
        "<div>Hard week</div><div>Didn't sleep well. Work felt like wading through mud. Writing it down helps a little.</div>",
        journal.id,
        now - 9 * day,
      ),
      mood: "tired",
    },
    {
      ...makeNote(
        "<div>First cold morning</div><div>Frost on the car and my breath in the air. Walked anyway. The park was empty except for one very determined jogger and a lot of crows.</div>",
        journal.id,
        now - 7 * day,
      ),
      mood: "calm",
    },
    makeNote(
      "<div>Things that make a good day</div><ul><li>A long walk without headphones</li><li>One real conversation</li><li>Writing something down before bed</li></ul>",
      ideas.id,
      now - 12 * day,
    ),
  ];
  // Sample writing history so the streak heatmap has something to show in the demo.
  const activity: AppData["activity"] = {};
  let rnd = 7;
  const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  for (let i = 300; i >= 2; i--) {
    const p = i < 40 ? 0.75 : 0.45;
    if (rand() < p) activity[dayKey(now - i * day)] = { words: Math.round(40 + rand() * 900), notes: [] };
  }
  for (const n of notes) {
    const k = dayKey(n.createdAt);
    activity[k] = { words: (activity[k]?.words || 0) + n.wordCount, notes: [...(activity[k]?.notes || []), n.id] };
  }
  return { ...emptyData(), folders: [journal, travel, ideas], notes, activity, profileRev: now };
}

/** Bring older saved data up to the current shape. */
function migrate(raw: unknown): AppData | null {
  const d = raw as Partial<AppData> & { version?: number };
  if (!d || typeof d !== "object") return null;
  if (d.version === 2) return { ...emptyData(), ...d, settings: { ...defaultSettings, ...d.settings } } as AppData;
  if (d.version === 1) {
    const now = Date.now();
    const notes = (d.notes || []).map((n) => ({
      ...n,
      hidden: n.hidden ?? false,
      locked: n.locked ?? false,
      cipher: n.cipher ?? null,
      mood: n.mood ?? null,
      rev: n.updatedAt || now,
    })) as Note[];
    const activity: AppData["activity"] = {};
    for (const n of notes) {
      const k = dayKey(n.createdAt);
      activity[k] = { words: (activity[k]?.words || 0) + n.wordCount, notes: [...(activity[k]?.notes || []), n.id] };
    }
    return {
      ...emptyData(),
      folders: (d.folders || []).map((f) => ({ ...f, rev: f.createdAt || now })) as Folder[],
      notes,
      settings: { ...defaultSettings, ...d.settings },
      activity,
      profileRev: now,
    };
  }
  return null;
}

function load(key: string, seedDemo: boolean): AppData {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const d = migrate(JSON.parse(raw));
      if (d) return d;
    }
  } catch {
    /* storage unavailable or corrupt */
  }
  return seedDemo ? seed() : emptyData();
}

function useStoreInternal(storageKey: string, seedDemo: boolean) {
  const [data, dispatch] = useReducer(reducer, null, emptyData);
  const [ready, setReady] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const wiped = useRef(false);

  useEffect(() => {
    dispatch({ type: "load", data: load(storageKey, seedDemo) });
    setReady(true);
  }, [storageKey, seedDemo]);

  const persist = useCallback(() => {
    if (wiped.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(dataRef.current));
    } catch {
      /* quota / private mode */
    }
  }, [storageKey]);

  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(persist, 200);
  }, [data, ready, persist]);

  useEffect(() => {
    window.addEventListener("beforeunload", persist);
    return () => window.removeEventListener("beforeunload", persist);
  }, [persist]);

  const actions = useMemo(
    () => ({
      createFolder: (name: string, parentId: string | null = null) => {
        const now = Date.now();
        const folder: Folder = { id: uid(), name, parentId, createdAt: now, rev: now };
        dispatch({ type: "createFolder", folder });
        return folder.id;
      },
      createNote: (folderId: string | null, opts: Partial<Pick<Note, "hidden">> & { content?: string } = {}) => {
        const { content = "", ...rest } = opts;
        const note = { ...makeNote(content, folderId, Date.now()), ...rest };
        dispatch({ type: "createNote", note });
        return note.id;
      },
      addNote: (note: Note) => dispatch({ type: "createNote", note }),
      renameFolder: (id: string, name: string) => dispatch({ type: "renameFolder", id, name }),
      deleteFolder: (id: string) => dispatch({ type: "deleteFolder", id }),
      moveFolder: (id: string, parentId: string | null) => dispatch({ type: "moveFolder", id, parentId }),
      updateNote: (id: string, content: string) => dispatch({ type: "updateNote", id, content }),
      updateLocked: (id: string, cipher: Cipher, wordCount: number) =>
        dispatch({ type: "updateLocked", id, cipher, wordCount }),
      lockNote: (id: string, cipher: Cipher) => dispatch({ type: "lockNote", id, cipher }),
      unlockNote: (id: string, content: string) => dispatch({ type: "unlockNote", id, content }),
      setHidden: (id: string, hidden: boolean) => dispatch({ type: "patchNote", id, patch: { hidden } }),
      setMood: (id: string, mood: MoodId | null) => dispatch({ type: "patchNote", id, patch: { mood } }),
      moveNote: (id: string, folderId: string | null) => dispatch({ type: "patchNote", id, patch: { folderId } }),
      deleteNote: (id: string) => dispatch({ type: "deleteNote", id }),
      restoreNote: (note: Note) => dispatch({ type: "restoreNote", note }),
      setSettings: (patch: Partial<Settings>) => dispatch({ type: "settings", patch }),
      setVault: (vault: Vault | null) => dispatch({ type: "setVault", vault }),
      saveTemplate: (template: Template) => dispatch({ type: "saveTemplate", template }),
      deleteTemplate: (id: string) => dispatch({ type: "deleteTemplate", id }),
      merge: (changes: RemoteChanges) => dispatch({ type: "merge", changes }),
      /** Remove this account's local copy (on sign-out) and stop saving. */
      wipe: () => {
        wiped.current = true;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        try {
          localStorage.removeItem(storageKey);
        } catch {}
      },
    }),
    [storageKey],
  );

  return { data, ready, dataRef, ...actions };
}

export type Store = ReturnType<typeof useStoreInternal>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({
  storageKey,
  seedDemo,
  children,
}: {
  storageKey: string;
  seedDemo: boolean;
  children: React.ReactNode;
}) {
  const store = useStoreInternal(storageKey, seedDemo);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const s = useContext(StoreContext);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
