"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { AppData, Folder, Note, Settings } from "./types";
import { deriveMeta, uid } from "./utils";

const STORAGE_KEY = "inkwell:v1";

const defaultSettings: Settings = { widgetCorner: "bottom-right", sidebarCollapsed: false };

type Action =
  | { type: "load"; data: AppData }
  | { type: "createFolder"; folder: Folder }
  | { type: "renameFolder"; id: string; name: string }
  | { type: "deleteFolder"; id: string }
  | { type: "moveFolder"; id: string; parentId: string | null }
  | { type: "createNote"; note: Note }
  | { type: "updateNote"; id: string; content: string }
  | { type: "deleteNote"; id: string }
  | { type: "restoreNote"; note: Note }
  | { type: "moveNote"; id: string; folderId: string | null }
  | { type: "settings"; patch: Partial<Settings> };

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

function reducer(state: AppData, a: Action): AppData {
  switch (a.type) {
    case "load":
      return a.data;
    case "createFolder":
      return { ...state, folders: [...state.folders, a.folder] };
    case "renameFolder":
      return {
        ...state,
        folders: state.folders.map((f) => (f.id === a.id ? { ...f, name: a.name.trim() || f.name } : f)),
      };
    case "deleteFolder": {
      const target = state.folders.find((f) => f.id === a.id);
      if (!target) return state;
      // Child folders and notes move up to the deleted folder's parent.
      return {
        ...state,
        folders: state.folders
          .filter((f) => f.id !== a.id)
          .map((f) => (f.parentId === a.id ? { ...f, parentId: target.parentId } : f)),
        notes: state.notes.map((n) => (n.folderId === a.id ? { ...n, folderId: target.parentId } : n)),
      };
    }
    case "moveFolder":
      if (a.parentId && isDescendant(state.folders, a.parentId, a.id)) return state;
      return { ...state, folders: state.folders.map((f) => (f.id === a.id ? { ...f, parentId: a.parentId } : f)) };
    case "createNote":
      return { ...state, notes: [a.note, ...state.notes] };
    case "updateNote":
      return {
        ...state,
        notes: state.notes.map((n) =>
          n.id === a.id && n.content !== a.content
            ? { ...n, content: a.content, ...deriveMeta(a.content), updatedAt: Date.now() }
            : n,
        ),
      };
    case "deleteNote":
      return { ...state, notes: state.notes.filter((n) => n.id !== a.id) };
    case "restoreNote":
      return { ...state, notes: [a.note, ...state.notes.filter((n) => n.id !== a.note.id)] };
    case "moveNote":
      return { ...state, notes: state.notes.map((n) => (n.id === a.id ? { ...n, folderId: a.folderId } : n)) };
    case "settings":
      return { ...state, settings: { ...state.settings, ...a.patch } };
  }
}

function seed(): AppData {
  const now = Date.now();
  const journal: Folder = { id: uid(), name: "Journal", parentId: null, createdAt: now };
  const travel: Folder = { id: uid(), name: "Travel", parentId: journal.id, createdAt: now };
  const ideas: Folder = { id: uid(), name: "Ideas", parentId: null, createdAt: now };
  const mk = (folderId: string | null, content: string, ago: number): Note => ({
    id: uid(),
    folderId,
    content,
    ...deriveMeta(content),
    createdAt: now - ago,
    updatedAt: now - ago,
  });
  return {
    version: 1,
    folders: [journal, travel, ideas],
    notes: [
      mk(
        null,
        "<div>Welcome to Inkwell</div><div>A quiet place to write. Everything saves as you type, and each note is stamped with the time you started it and the last time you touched it.</div><div><br></div><div>A few things to try:</div><ul class=\"checklist\"><li data-checked=\"true\">Open this note</li><li>Drag the little clock in the corner to another corner</li><li>Drag a note onto a folder in the sidebar</li><li>Right-click a folder to rename it, nest it, or delete it</li></ul>",
        60 * 1000,
      ),
      mk(
        journal.id,
        "<div>Slow Sunday</div><div>Woke up before the alarm for once. Made coffee, sat by the window and watched the street come alive. I want more mornings that start like this.</div>",
        26 * 3600 * 1000,
      ),
      mk(
        travel.id,
        "<div>Lisbon, day two</div><div>Got lost in Alfama on purpose. Tiles everywhere, the smell of grilled sardines, and a tram that groaned up the hill like it had opinions.</div>",
        4 * 86400 * 1000,
      ),
      mk(
        ideas.id,
        "<div>Things that make a good day</div><ul><li>A long walk without headphones</li><li>One real conversation</li><li>Writing something down before bed</li></ul>",
        12 * 86400 * 1000,
      ),
    ],
    settings: defaultSettings,
  };
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d && d.version === 1) return { ...d, settings: { ...defaultSettings, ...d.settings } };
    }
  } catch {
    /* storage unavailable or corrupt: fall back to seed */
  }
  return seed();
}

function useStoreInternal() {
  const [data, dispatch] = useReducer(reducer, null, (): AppData => ({
    version: 1,
    folders: [],
    notes: [],
    settings: defaultSettings,
  }));
  const [ready, setReady] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    dispatch({ type: "load", data: load() });
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* ignore quota / private mode */
      }
    }, 200);
  }, [data, ready]);

  // Flush pending writes when the tab is closed.
  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(dataRef.current));
      } catch {}
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);
  const createFolder = useCallback((name: string, parentId: string | null = null) => {
    const folder: Folder = { id: uid(), name, parentId, createdAt: Date.now() };
    dispatch({ type: "createFolder", folder });
    return folder.id;
  }, []);

  const createNote = useCallback((folderId: string | null) => {
    const now = Date.now();
    const note: Note = {
      id: uid(),
      folderId,
      content: "",
      title: "",
      preview: "",
      wordCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    dispatch({ type: "createNote", note });
    return note.id;
  }, []);

  const actions = useMemo(
    () => ({
      createFolder,
      createNote,
      renameFolder: (id: string, name: string) => dispatch({ type: "renameFolder", id, name }),
      deleteFolder: (id: string) => dispatch({ type: "deleteFolder", id }),
      moveFolder: (id: string, parentId: string | null) => dispatch({ type: "moveFolder", id, parentId }),
      updateNote: (id: string, content: string) => dispatch({ type: "updateNote", id, content }),
      deleteNote: (id: string) => dispatch({ type: "deleteNote", id }),
      restoreNote: (note: Note) => dispatch({ type: "restoreNote", note }),
      moveNote: (id: string, folderId: string | null) => dispatch({ type: "moveNote", id, folderId }),
      setSettings: (patch: Partial<Settings>) => dispatch({ type: "settings", patch }),
    }),
    [createFolder, createNote],
  );

  return { data, ready, ...actions };
}

type Store = ReturnType<typeof useStoreInternal>;
const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const store = useStoreInternal();
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const s = useContext(StoreContext);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
