"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { makeNote, useStore, WELCOME_HTML, type RemoteChanges } from "./store";
import { supabase } from "./supabase";
import type { AppData, Cipher, DayActivity, Folder, MoodId, Note, Settings, Template, Vault } from "./types";

/* ───────────── Row mapping (database ⇄ app) ───────────── */

export interface NoteRow {
  id: string;
  user_id?: string;
  folder_id: string | null;
  content: string;
  title: string;
  preview: string;
  word_count: number;
  mood: string | null;
  hidden: boolean;
  locked: boolean;
  cipher: Cipher | null;
  created_at: number;
  updated_at: number;
  rev: number;
  deleted: boolean;
}
export interface FolderRow {
  id: string;
  user_id?: string;
  name: string;
  parent_id: string | null;
  created_at: number;
  rev: number;
  deleted: boolean;
}
export interface ProfileRow {
  user_id?: string;
  settings: Settings;
  vault: Vault | null;
  activity: Record<string, DayActivity>;
  rev: number;
}

export const noteToRow = (n: Note, userId: string): NoteRow => ({
  id: n.id,
  user_id: userId,
  folder_id: n.folderId,
  // Locked notes never carry plaintext; the database enforces this too.
  content: n.locked ? "" : n.content,
  title: n.locked ? "" : n.title,
  preview: n.locked ? "" : n.preview,
  word_count: n.wordCount,
  mood: n.mood,
  hidden: n.hidden,
  locked: n.locked,
  cipher: n.locked ? n.cipher : null,
  created_at: n.createdAt,
  updated_at: n.updatedAt,
  rev: n.rev,
  deleted: false,
});

export const rowToNote = (r: NoteRow): Note => ({
  id: r.id,
  folderId: r.folder_id,
  content: r.content || "",
  title: r.title || "",
  preview: r.preview || "",
  wordCount: r.word_count || 0,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  rev: Number(r.rev),
  hidden: !!r.hidden,
  locked: !!r.locked,
  cipher: r.cipher,
  mood: (r.mood as MoodId) || null,
});

export const folderToRow = (f: Folder, userId: string): FolderRow => ({
  id: f.id,
  user_id: userId,
  name: f.name,
  parent_id: f.parentId,
  created_at: f.createdAt,
  rev: f.rev,
  deleted: false,
});

export const rowToFolder = (r: FolderRow): Folder => ({
  id: r.id,
  name: r.name,
  parentId: r.parent_id,
  createdAt: Number(r.created_at),
  rev: Number(r.rev),
});

/** Turn fetched rows into a change set for the store's merge. */
export function rowsToChanges(notes: NoteRow[], folders: FolderRow[], profile: ProfileRow | null): RemoteChanges {
  const deletedIds = [
    ...notes.filter((r) => r.deleted).map((r) => ({ id: r.id, at: Number(r.rev) })),
    ...folders.filter((r) => r.deleted).map((r) => ({ id: r.id, at: Number(r.rev) })),
  ];
  return {
    notes: notes.filter((r) => !r.deleted).map(rowToNote),
    folders: folders.filter((r) => !r.deleted).map(rowToFolder),
    deletedIds,
    profile: profile ? profileFromRow(profile) : undefined,
  };
}

/**
 * Templates travel inside the profile's `settings` JSON, so no database change was needed to add them.
 */
function profileFromRow(p: ProfileRow) {
  const { templates, ...settings } = (p.settings || {}) as Settings & { templates?: Template[] };
  return {
    settings: settings as Settings,
    vault: p.vault,
    activity: p.activity || {},
    templates: Array.isArray(templates) ? templates : undefined,
    rev: Number(p.rev),
  };
}

/** What needs uploading: anything changed since it was last pushed. */
export function dirtySet(d: AppData, pushed: Record<string, number>) {
  return {
    notes: d.notes.filter((n) => n.rev > (pushed[n.id] ?? 0)),
    folders: d.folders.filter((f) => f.rev > (pushed[f.id] ?? 0)),
    deletes: Object.entries(d.tombstones).filter(([id, at]) => at > (pushed[id] ?? 0)),
    profile: d.profileRev > (pushed[PROFILE] ?? 0),
  };
}

const PROFILE = "__profile";

/* ───────────── Sync engine ───────────── */

export type SyncStatus = "syncing" | "synced" | "offline" | "error";

async function fetchAll<T>(table: string): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase().from(table).select("*").range(from, from + page - 1);
    if (error) throw error;
    out.push(...((data || []) as T[]));
    if (!data || data.length < page) return out;
  }
}

/**
 * Local-first sync. The local cache is the source of truth for the UI; changes upload in the
 * background, remote changes arrive on load, on focus, and live over Supabase Realtime.
 * Conflicts resolve per record by `rev` (last write wins); deletions travel as tombstones.
 */
export function useCloudSync(userId: string) {
  const store = useStore();
  const [status, setStatus] = useState<SyncStatus>("syncing");
  const pushedKey = `inkwell:pushed:${userId}`;
  const pushed = useRef<Record<string, number>>({});
  const ready = useRef(false);
  const busy = useRef(false);
  const again = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      pushed.current = JSON.parse(localStorage.getItem(pushedKey) || "{}");
    } catch {
      pushed.current = {};
    }
  }, [pushedKey]);

  const savePushed = useCallback(() => {
    try {
      localStorage.setItem(pushedKey, JSON.stringify(pushed.current));
    } catch {}
  }, [pushedKey]);

  const markPushed = useCallback((id: string, rev: number) => {
    pushed.current[id] = Math.max(pushed.current[id] ?? 0, rev);
  }, []);

  const pull = useCallback(async () => {
    const sb = supabase();
    const [notes, folders, prof] = await Promise.all([
      fetchAll<NoteRow>("notes"),
      fetchAll<FolderRow>("folders"),
      sb.from("profiles").select("*").maybeSingle(),
    ]);
    if (prof.error) throw prof.error;
    const profile = prof.data as ProfileRow | null;
    for (const r of notes) markPushed(r.id, Number(r.rev));
    for (const r of folders) markPushed(r.id, Number(r.rev));
    if (profile) markPushed(PROFILE, Number(profile.rev));
    savePushed();
    store.merge(rowsToChanges(notes, folders, profile));
    return { empty: notes.length === 0 && folders.length === 0 };
  }, [store, markPushed, savePushed]);

  const push = useCallback(async () => {
    if (!ready.current) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    const d = store.dataRef.current;
    const dirty = dirtySet(d, pushed.current);
    if (!dirty.notes.length && !dirty.folders.length && !dirty.deletes.length && !dirty.profile) {
      setStatus(navigator.onLine ? "synced" : "offline");
      return;
    }
    if (!navigator.onLine) {
      setStatus("offline");
      return;
    }
    busy.current = true;
    setStatus("syncing");
    try {
      const sb = supabase();
      if (dirty.folders.length) {
        const { error } = await sb.from("folders").upsert(dirty.folders.map((f) => folderToRow(f, userId)));
        if (error) throw error;
        dirty.folders.forEach((f) => markPushed(f.id, f.rev));
      }
      if (dirty.notes.length) {
        const { error } = await sb.from("notes").upsert(dirty.notes.map((n) => noteToRow(n, userId)));
        if (error) throw error;
        dirty.notes.forEach((n) => markPushed(n.id, n.rev));
      }
      for (const [id, at] of dirty.deletes) {
        // Wipe the content as well as flagging it, so nothing readable lingers on the server.
        const n = await sb
          .from("notes")
          .update({ deleted: true, rev: at, content: "", title: "", preview: "", cipher: null, locked: false })
          .eq("id", id);
        if (n.error) throw n.error;
        const f = await sb.from("folders").update({ deleted: true, rev: at }).eq("id", id);
        if (f.error) throw f.error;
        markPushed(id, at);
      }
      if (dirty.profile) {
        const row: ProfileRow = {
          user_id: userId,
          settings: { ...d.settings, templates: d.templates } as Settings,
          vault: d.vault,
          activity: d.activity,
          rev: d.profileRev,
        };
        const { error } = await sb.from("profiles").upsert(row);
        if (error) throw error;
        markPushed(PROFILE, d.profileRev);
      }
      savePushed();
      setStatus("synced");
    } catch (e) {
      console.warn("Inkwell sync failed", e);
      setStatus(navigator.onLine ? "error" : "offline");
      if (retry.current) clearTimeout(retry.current);
      retry.current = setTimeout(() => void push(), 8000);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void push();
      }
    }
  }, [store, userId, markPushed, savePushed]);

  // Initial pull, then upload anything local that's newer.
  useEffect(() => {
    if (!store.ready) return;
    let cancelled = false;
    (async () => {
      try {
        const { empty } = await pull();
        if (cancelled) return;
        ready.current = true;
        const d = store.dataRef.current;
        if (empty && d.notes.length === 0 && d.folders.length === 0) {
          store.addNote({ ...makeNote(WELCOME_HTML, null, Date.now()), mood: "calm" });
        }
        setTimeout(() => void push(), 50);
      } catch (e) {
        console.warn("Inkwell pull failed", e);
        ready.current = true;
        setStatus(navigator.onLine ? "error" : "offline");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.ready]);

  // Upload shortly after local changes settle.
  useEffect(() => {
    if (!ready.current) return;
    const t = setTimeout(() => void push(), 1200);
    return () => clearTimeout(t);
  }, [store.data, push]);

  // Catch up when coming back online or returning to the tab.
  useEffect(() => {
    const online = () => void push();
    const offline = () => setStatus("offline");
    const visible = () => {
      if (!document.hidden && ready.current) pull().then(() => push()).catch(() => {});
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [push, pull]);

  // Live updates from other devices.
  useEffect(() => {
    const sb = supabase();
    const filter = `user_id=eq.${userId}`;
    const apply = (table: string, row: Record<string, unknown> | null) => {
      if (!row || !row.id && table !== "profiles") return;
      if (table === "notes") {
        const r = row as unknown as NoteRow;
        markPushed(r.id, Number(r.rev));
        store.merge(rowsToChanges([r], [], null));
      } else if (table === "folders") {
        const r = row as unknown as FolderRow;
        markPushed(r.id, Number(r.rev));
        store.merge(rowsToChanges([], [r], null));
      } else {
        const r = row as unknown as ProfileRow;
        markPushed(PROFILE, Number(r.rev));
        store.merge(rowsToChanges([], [], r));
      }
      savePushed();
    };
    const ch = sb.channel(`inkwell:${userId}`);
    for (const table of ["notes", "folders", "profiles"]) {
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter }, (p) =>
        apply(table, p.new as Record<string, unknown>),
      );
    }
    ch.subscribe();
    return () => {
      void sb.removeChannel(ch);
    };
  }, [userId, store, markPushed, savePushed]);

  return status;
}
