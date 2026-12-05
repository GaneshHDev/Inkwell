"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { downloadText, noteMarkdown, printNote, slugify } from "@/lib/export";
import { StoreProvider, useStore } from "@/lib/store";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { useCloudSync, type SyncStatus } from "@/lib/sync";
import type { Folder, MoodId, Note, Template, View } from "@/lib/types";
import { expandTemplate } from "@/lib/templates";
import { lookBack } from "@/lib/lookback";
import { htmlToLines } from "@/lib/utils";
import { displayOf, useVault, VaultProvider } from "@/lib/vault";
import { AuthScreen } from "./AuthScreen";
import { Editor } from "./Editor";
import {
  IconBack,
  IconCompose,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconFile,
  IconFolder,
  IconFolderPlus,
  IconKeyboard,
  IconLogout,
  IconLock,
  IconMove,
  IconNotes,
  IconPencil,
  IconTemplate,
  IconTrash,
  IconUnlock,
} from "./Icons";
import { computeStreaks, Insights } from "./Insights";
import { CreatePassphraseModal, LockScreen, UnlockModal } from "./Lock";
import { NoteList } from "./NoteList";
import { ContextMenu, MenuItem, Modal, Toast } from "./Overlays";
import { Sidebar } from "./Sidebar";
import { TemplateEditor, TemplateGallery, TemplateStarter } from "./Templates";

type MobileView = "sidebar" | "list" | "editor";
type Account = { email: string; status: SyncStatus; onSignOut: () => void; onDeleteAccount: () => void } | null;

/* ───────────── Entry points: local-only or signed-in cloud mode ───────────── */

export default function InkwellApp() {
  return cloudEnabled ? <CloudApp /> : <LocalApp />;
}

function LocalApp() {
  return (
    <StoreProvider storageKey="inkwell:v1" seedDemo>
      <VaultProvider>
        <Shell account={null} />
      </VaultProvider>
    </StoreProvider>
  );
}

function CloudApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <div className="boot" />;
  if (session && recovery) return <AuthScreen initialMode="reset" onResetDone={() => setRecovery(false)} />;
  if (!session) {
    const signup = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("signup");
    return <AuthScreen initialMode={signup ? "signup" : "signin"} />;
  }
  const user = session.user;
  return (
    <StoreProvider key={user.id} storageKey={`inkwell:v2:${user.id}`} seedDemo={false}>
      <VaultProvider>
        <CloudShell userId={user.id} email={user.email || "Signed in"} />
      </VaultProvider>
    </StoreProvider>
  );
}

function CloudShell({ userId, email }: { userId: string; email: string }) {
  const status = useCloudSync(userId);
  const store = useStore();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleteErr, setDeleteErr] = useState("");
  const [busy, setBusy] = useState(false);

  const deleteAccount = useCallback(async () => {
    setBusy(true);
    setDeleteErr("");
    const { error } = await supabase().rpc("delete_user");
    if (error) {
      setBusy(false);
      setDeleteErr(
        /delete_user|PGRST202|function/i.test(error.message)
          ? "Account deletion isn’t set up on the server yet. Run supabase/migrations/0002_delete_account.sql in Supabase."
          : error.message,
      );
      return;
    }
    store.wipe();
    try {
      localStorage.removeItem(`inkwell:pushed:${userId}`);
    } catch {}
    await supabase().auth.signOut();
  }, [store, userId]);

  const signOut = useCallback(async () => {
    // Clear this device's copy so the next person on it can't read your entries.
    store.wipe();
    try {
      localStorage.removeItem(`inkwell:pushed:${userId}`);
    } catch {}
    await supabase().auth.signOut();
  }, [store, userId]);

  return (
    <>
      <Shell
        account={{
          email,
          status,
          onSignOut: () => (status === "synced" ? void signOut() : setAsking(true)),
          onDeleteAccount: () => {
            setConfirmText("");
            setDeleteErr("");
            setDeleting(true);
          },
        }}
      />
      {deleting && (
        <Modal
          title="Delete your account?"
          onClose={() => !busy && setDeleting(false)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setDeleting(false)} disabled={busy}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={confirmText !== "DELETE" || busy}
                onClick={() => void deleteAccount()}
              >
                {busy ? "Deleting…" : "Delete everything"}
              </button>
            </>
          }
        >
          <p>
            This permanently deletes your account and every entry, folder and setting in it, on every device. It can’t
            be undone.
          </p>
          <p>
            Type <strong>DELETE</strong> to confirm.
          </p>
          <input
            id="delete-confirm"
            className="field"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            autoComplete="off"
          />
          {deleteErr && <div className="form-error" style={{ marginTop: 10 }}>{deleteErr}</div>}
        </Modal>
      )}
      {asking && (
        <Modal
          title="Sign out before everything has synced?"
          onClose={() => setAsking(false)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setAsking(false)}>
                Stay signed in
              </button>
              <button className="btn danger" onClick={() => void signOut()}>
                Sign out anyway
              </button>
            </>
          }
        >
          Some recent changes haven’t reached the cloud yet. Signing out now removes them from this device, and they’ll be
          lost.
        </Modal>
      )}
    </>
  );
}

/* ───────────── The app ───────────── */

type Pending = { kind: "lock" | "lockNew"; id: string };

function Shell({ account }: { account: Account }) {
  const store = useStore();
  const vault = useVault();
  const { data, ready } = store;
  const [view, setView] = useState<View>({ type: "all" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNew, setFocusNew] = useState(false);
  const [query, setQuery] = useState("");
  const [moodFilter, setMoodFilter] = useState<MoodId | null>(null);
  const [editingFolder, setEditingFolder] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [confirm, setConfirm] = useState<Folder | null>(null);
  const [toast, setToast] = useState<{ message: string; action?: string; onAction?: () => void } | null>(null);
  const [mobile, setMobile] = useState<MobileView>("list");
  const [focus, setFocus] = useState(false);
  const [dialog, setDialog] = useState<"create" | "unlock" | "shortcuts" | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [gallery, setGallery] = useState(false);
  /** undefined: closed; null: new template; Template: edit or customize. */
  const [editingTemplate, setEditingTemplate] = useState<Template | null | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const vaultRef = useRef(vault);
  vaultRef.current = vault;
  const closeToast = useCallback(() => setToast(null), []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const folderPath = useCallback(
    (id: string | null): string => {
      const parts: string[] = [];
      let cur = data.folders.find((f) => f.id === id);
      const seen = new Set<string>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        parts.unshift(cur.name);
        cur = data.folders.find((f) => f.id === cur!.parentId);
      }
      return parts.join(" / ");
    },
    [data.folders],
  );

  /** Plain HTML of an entry, decrypting locked ones when the vault is open. */
  const htmlOf = useCallback((n: Note) => (n.locked ? (vault.plain[n.id]?.html ?? "") : n.content), [vault.plain]);

  useEffect(() => {
    if (view.type === "folder" && ready && !data.folders.some((f) => f.id === view.id)) setView({ type: "all" });
  }, [data.folders, view, ready]);

  // Search index: lowercased text per entry (locked entries only while unlocked).
  const searchIndex = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of data.notes) {
      const html = n.locked ? vault.plain[n.id]?.html : n.content;
      m.set(n.id, html ? htmlToLines(html).join("\n").toLowerCase() : "");
    }
    return m;
  }, [data.notes, vault.plain]);

  const visibleNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = data.notes;
    if (view.type === "hidden") list = list.filter((n) => n.hidden);
    else {
      list = list.filter((n) => !n.hidden);
      if (!q && view.type === "folder") list = list.filter((n) => n.folderId === view.id);
      if (!q && view.type === "locked") list = list.filter((n) => n.locked);
    }
    if (q) list = list.filter((n) => searchIndex.get(n.id)?.includes(q));
    if (moodFilter) list = list.filter((n) => n.mood === moodFilter);
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [data.notes, view, query, moodFilter, searchIndex]);

  const selected = data.notes.find((n) => n.id === selectedId) || null;

  useEffect(() => {
    if (!ready || view.type === "streak") return;
    if (selectedId && visibleNotes.some((n) => n.id === selectedId)) return;
    if (selectedId && query) return;
    setSelectedId(visibleNotes[0]?.id ?? null);
    setFocusNew(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, view, visibleNotes.length, moodFilter]);

  /** Run a pending lock as soon as the vault is open (right after setup or unlock). */
  useEffect(() => {
    if (!pending || !vault.unlocked) return;
    const p = pending;
    setPending(null);
    const n = store.dataRef.current.notes.find((x) => x.id === p.id);
    if (!n || n.locked) return;
    void vault.lockNote(n.id, n.content).then(() => {
      if (p.kind === "lock") setToast({ message: "Entry locked and encrypted." });
    });
  }, [pending, vault, store]);

  const requireVault = useCallback((p: Pending) => {
    setPending(p);
    const v = vaultRef.current;
    if (!v.unlocked) setDialog(v.hasVault ? "unlock" : "create");
  }, []);

  const discardIfEmpty = useCallback(
    (id: string | null) => {
      if (!id) return;
      const n = store.dataRef.current.notes.find((x) => x.id === id);
      if (n && !n.locked && !n.content && !n.title) store.deleteNote(id);
    },
    [store],
  );

  const openNote = useCallback(
    (id: string) => {
      if (id !== selectedId) discardIfEmpty(selectedId);
      setSelectedId(id);
      setFocusNew(false);
      setMobile("editor");
    },
    [selectedId, discardIfEmpty],
  );

  const newNote = useCallback((arg?: Template | React.SyntheticEvent) => {
    // Also used directly as a click handler, so ignore anything that isn't a template.
    const template = arg && "content" in arg && "name" in arg ? (arg as Template) : undefined;
    discardIfEmpty(selectedId);
    let target = view;
    if (view.type === "streak") {
      target = { type: "all" };
      setView(target);
    }
    const id = store.createNote(target.type === "folder" ? target.id : null, {
      hidden: target.type === "hidden",
      content: template ? expandTemplate(template.content) : "",
    });
    setQuery("");
    setMoodFilter(null);
    setSelectedId(id);
    setFocusNew(true);
    setMobile("editor");
    if (target.type === "locked") requireVault({ kind: "lockNew", id });
  }, [view, store, selectedId, discardIfEmpty, requireVault]);

  const selectView = (v: View) => {
    discardIfEmpty(selectedId);
    setView(v);
    setQuery("");
    setSelectedId(null);
    setFocus(false);
    setMobile(v.type === "streak" ? "list" : "list");
  };

  const newFolder = (parentId: string | null = null) => {
    const id = store.createFolder("New Folder", parentId);
    setEditingFolder(id);
    setMobile("sidebar");
  };

  const deleteNote = useCallback(
    (note: Note) => {
      const idx = visibleNotes.findIndex((n) => n.id === note.id);
      const next = visibleNotes[idx + 1] || visibleNotes[idx - 1];
      store.deleteNote(note.id);
      if (selectedId === note.id) {
        setSelectedId(next?.id ?? null);
        setMobile("list");
      }
      if (note.content || note.locked)
        setToast({
          message: `Deleted “${displayOf(note, vault.plain).title || "Untitled entry"}”`,
          action: "Undo",
          onAction: () => {
            store.restoreNote(note);
            setSelectedId(note.id);
          },
        });
    },
    [visibleNotes, store, selectedId, vault.plain],
  );

  const toggleLock = useCallback(
    (note: Note) => {
      if (!note.locked) return requireVault({ kind: "lock", id: note.id });
      const v = vaultRef.current;
      if (!v.unlocked) return setDialog("unlock");
      void v.removeLock(note.id).then(() => setToast({ message: "Lock removed. This entry is no longer encrypted." }));
    },
    [requireVault],
  );

  const toggleHidden = useCallback(
    (note: Note) => {
      store.setHidden(note.id, !note.hidden);
      setToast({
        message: note.hidden ? "Entry is visible again." : "Entry hidden. You’ll find it under Hidden.",
        action: "Undo",
        onAction: () => store.setHidden(note.id, note.hidden),
      });
    },
    [store],
  );

  const exportNote = (note: Note, kind: "md" | "pdf") => {
    const title = displayOf(note, vault.plain).title || "Untitled entry";
    if (kind === "md") downloadText(`${slugify(title)}.md`, noteMarkdown(note, htmlOf(note)));
    else printNote(title);
  };

  const moveMenuItems = (note: Note): MenuItem[] => {
    const items: MenuItem[] = [
      {
        label: "No folder",
        icon: <IconNotes size={14} />,
        disabled: note.folderId === null,
        onSelect: () => store.moveNote(note.id, null),
      },
    ];
    const walk = (parent: string | null, depth: number) => {
      data.folders
        .filter((f) => f.parentId === parent)
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach((f) => {
          items.push({
            label: " ".repeat(depth) + f.name,
            icon: <IconFolder size={14} />,
            disabled: note.folderId === f.id,
            onSelect: () => store.moveNote(note.id, f.id),
          });
          walk(f.id, depth + 1);
        });
    };
    walk(null, 0);
    return items;
  };

  const noteActions = (note: Note, at: { x: number; y: number }, withMove: boolean): MenuItem[] => [
    ...(withMove
      ? moveMenuItems(note)
      : [
          {
            label: "Move to…",
            icon: <IconMove size={14} />,
            onSelect: () => setTimeout(() => setMenu({ ...at, items: moveMenuItems(note) })),
          },
        ]),
    { separator: true, label: "" },
    note.hidden
      ? { label: "Unhide", icon: <IconEye size={14} />, onSelect: () => toggleHidden(note) }
      : { label: "Hide", icon: <IconEyeOff size={14} />, onSelect: () => toggleHidden(note) },
    note.locked
      ? { label: "Remove Lock", icon: <IconUnlock size={14} />, onSelect: () => toggleLock(note) }
      : { label: "Lock", icon: <IconLock size={14} />, onSelect: () => toggleLock(note) },
    ...(!note.locked || vault.unlocked
      ? [
          { separator: true, label: "" },
          {
            label: "Save as Template",
            icon: <IconTemplate size={14} />,
            disabled: !htmlOf(note),
            onSelect: () =>
              setEditingTemplate({
                id: "",
                name: displayOf(note, vault.plain).title || "My template",
                content: htmlOf(note),
                createdAt: 0,
              }),
          },
          { label: "Export as Markdown", icon: <IconDownload size={14} />, onSelect: () => exportNote(note, "md") },
          { label: "Export as PDF", icon: <IconFile size={14} />, onSelect: () => exportNote(note, "pdf") },
        ]
      : []),
    { separator: true, label: "" },
    { label: "Delete Entry", icon: <IconTrash size={14} />, danger: true, onSelect: () => deleteNote(note) },
  ];

  const folderMenu = (e: { clientX: number; clientY: number }, f: Folder) =>
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: "New Entry Here",
          icon: <IconCompose size={14} />,
          onSelect: () => {
            setView({ type: "folder", id: f.id });
            const id = store.createNote(f.id);
            setSelectedId(id);
            setFocusNew(true);
            setMobile("editor");
          },
        },
        { label: "New Subfolder", icon: <IconFolderPlus size={14} />, onSelect: () => newFolder(f.id) },
        { label: "Rename", icon: <IconPencil size={14} />, onSelect: () => setEditingFolder(f.id) },
        ...(f.parentId
          ? [{ label: "Move to Top Level", icon: <IconFolder size={14} />, onSelect: () => store.moveFolder(f.id, null) }]
          : []),
        { separator: true, label: "" },
        { label: "Delete Folder", icon: <IconTrash size={14} />, danger: true, onSelect: () => setConfirm(f) },
      ],
    });

  const onSave = useCallback(
    (id: string, html: string) => {
      const n = store.dataRef.current.notes.find((x) => x.id === id);
      if (!n) return;
      if (n.locked) void vaultRef.current.saveLocked(id, html);
      else store.updateNote(id, html);
    },
    [store],
  );

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const modal = !!document.querySelector(".modal");
      if (e.altKey && !mod && e.code === "KeyN") {
        e.preventDefault();
        newNote();
      } else if (e.altKey && !mod && e.code === "KeyT") {
        e.preventDefault();
        if (!modal) setGallery(true);
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobile("list");
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        if (selected && !modal) toggleLock(selected);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        if (selected && !modal) toggleHidden(selected);
      } else if (mod && e.key === ".") {
        e.preventDefault();
        if (view.type !== "streak") setFocus((f) => !f);
      } else if (mod && e.key === "/") {
        e.preventDefault();
        setDialog((d) => (d === "shortcuts" ? null : "shortcuts"));
      } else if (e.key === "Escape" && focus && !modal && !document.querySelector(".menu")) {
        setFocus(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newNote, focus, selected, toggleLock, toggleHidden, view.type]);

  const streak = useMemo(() => computeStreaks(data.activity).current, [data.activity]);
  const memories = useMemo(() => lookBack(data.notes), [data.notes]);

  /** Jump to an entry from anywhere (Look back, streak page). */
  const openAnywhere = (id: string) => {
    discardIfEmpty(selectedId);
    setView({ type: "all" });
    setQuery("");
    setMoodFilter(null);
    setSelectedId(id);
    setFocusNew(false);
    setMobile("editor");
  };

  if (!ready) return <div className="boot" />;

  const viewTitle =
    view.type === "all"
      ? "All Notes"
      : view.type === "hidden"
        ? "Hidden"
        : view.type === "locked"
          ? "Locked"
          : view.type === "streak"
            ? "Writing streak"
            : data.folders.find((f) => f.id === view.id)?.name || "Notes";
  const emptyHint =
    view.type === "hidden"
      ? "Hidden entries stay out of All Notes and your folders. Hide one from its ⋯ menu."
      : view.type === "locked"
        ? "Locked entries are encrypted with your passphrase. Lock one with ⌘/Ctrl + L."
        : "Nothing here yet.";
  const collapsed = data.settings.sidebarCollapsed;
  const sealed = !!selected?.locked && !vault.unlocked;
  const decrypting = !!selected?.locked && vault.unlocked && vault.plain[selected.id] === undefined;

  return (
    <div
      className={`app m-${mobile}${collapsed ? " sidebar-collapsed" : ""}${
        focus && selected && view.type !== "streak" ? " focus-mode" : ""
      }`}
    >
      <div className="pane pane-sidebar">
        <Sidebar
          view={view}
          onSelect={selectView}
          editingId={editingFolder}
          setEditingId={setEditingFolder}
          onFolderMenu={folderMenu}
          onNewFolder={() => newFolder(null)}
          onCollapse={() => store.setSettings({ sidebarCollapsed: true })}
          streak={streak}
          vaultUnlocked={vault.unlocked}
          onLockNow={() => {
            vault.lockNow();
            setToast({ message: "Locked entries are locked again." });
          }}
          onLockNote={(id) => requireVault({ kind: "lock", id })}
          onShortcuts={() => setDialog("shortcuts")}
          account={account}
          onTemplates={() => setGallery(true)}
          memory={
            memories[0]
              ? {
                  label: memories[0].label,
                  title: displayOf(memories[0].note, vault.plain).title || "Untitled entry",
                  id: memories[0].note.id,
                  count: memories.length,
                }
              : null
          }
          onOpenMemory={(id) => (memories.length > 1 ? selectView({ type: "streak" }) : openAnywhere(id))}
          onAccountMenu={(e) =>
            account &&
            setMenu({
              x: e.clientX,
              y: e.clientY,
              items: [
                { label: "Keyboard Shortcuts", icon: <IconKeyboard size={14} />, onSelect: () => setDialog("shortcuts") },
                { label: "Sign Out", icon: <IconLogout size={14} />, onSelect: account.onSignOut },
                { separator: true, label: "" },
                { label: "Delete Account…", icon: <IconTrash size={14} />, danger: true, onSelect: account.onDeleteAccount },
              ],
            })
          }
        />
      </div>

      {view.type === "streak" ? (
        <div className="pane pane-list pane-wide">
          <Insights
            data={data}
            onBack={() => setMobile("sidebar")}
            onWrite={newNote}
            memories={memories}
            display={(n) => displayOf(n, vault.plain)}
            onOpen={openAnywhere}
          />
        </div>
      ) : (
        <>
          <div className="pane pane-list">
            <NoteList
              ref={searchRef}
              title={viewTitle}
              notes={visibleNotes}
              folders={data.folders}
              selectedId={selectedId}
              query={query}
              setQuery={setQuery}
              onOpen={openNote}
              onNew={newNote}
              onNoteMenu={(e, n) =>
                setMenu({ x: e.clientX, y: e.clientY, items: noteActions(n, { x: e.clientX, y: e.clientY }, true) })
              }
              onBack={() => setMobile("sidebar")}
              sidebarCollapsed={collapsed}
              onShowSidebar={() => store.setSettings({ sidebarCollapsed: false })}
              animKey={view.type === "folder" ? view.id : view.type}
              showFolder={view.type !== "folder"}
              display={(n) => displayOf(n, vault.plain)}
              moodFilter={moodFilter}
              setMoodFilter={setMoodFilter}
              emptyHint={emptyHint}
              onTemplates={() => setGallery(true)}
            />
          </div>
          <div className="pane pane-editor">
            {selected && sealed ? (
              <div className="sealed-wrap">
                <header className="mobile-bar mobile-only">
                  <button className="icon-btn" onClick={() => setMobile("list")} aria-label="Back to entries">
                    <IconBack />
                  </button>
                </header>
                <LockScreen key={selected.id} />
              </div>
            ) : selected && !decrypting ? (
              <Editor
                key={selected.id}
                note={selected}
                content={htmlOf(selected)}
                onSave={onSave}
                folderName={folderPath(selected.folderId) || "No folder"}
                autoFocus={focusNew}
                onBack={() => {
                  discardIfEmpty(selected.id);
                  setMobile("list");
                }}
                onMoveMenu={(e) => setMenu({ x: e.clientX, y: e.clientY, items: moveMenuItems(selected) })}
                onMore={(e) =>
                  setMenu({
                    x: e.clientX,
                    y: e.clientY,
                    items: noteActions(selected, { x: e.clientX, y: e.clientY }, false),
                  })
                }
                onToggleLock={() => toggleLock(selected)}
                onMood={(m) => store.setMood(selected.id, m)}
                focus={focus}
                onToggleFocus={() => setFocus((f) => !f)}
                starter={
                  !selected.content && !selected.locked ? (
                    <TemplateStarter
                      custom={data.templates}
                      onUse={(t) => newNote(t)}
                      onBrowse={() => setGallery(true)}
                    />
                  ) : null
                }
              />
            ) : selected ? (
              <div className="editor-empty" />
            ) : (
              <div className="editor-empty">
                <div className="editor-empty-inner">
                  <div className="brand-mark large" />
                  <p>Pick an entry, or start a fresh page.</p>
                  <button className="btn" onClick={newNote}>
                    New entry
                  </button>
                  <div className="shortcut-hints">
                    <span>
                      <kbd>Alt</kbd>
                      <kbd>N</kbd> new entry
                    </span>
                    <span>
                      <kbd>⌘/Ctrl</kbd>
                      <kbd>/</kbd> all shortcuts
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
      {confirm && (
        <Modal
          title={`Delete “${confirm.name}”?`}
          onClose={() => setConfirm(null)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  store.deleteFolder(confirm.id);
                  setConfirm(null);
                }}
                autoFocus
              >
                Delete Folder
              </button>
            </>
          }
        >
          Its entries and subfolders won’t be deleted. They’ll move up to{" "}
          {confirm.parentId ? `“${folderPath(confirm.parentId)}”` : "All Notes"}.
        </Modal>
      )}
      {dialog === "create" && (
        <CreatePassphraseModal
          onDone={() => setDialog(null)}
          onClose={() => {
            setDialog(null);
            setPending(null);
          }}
        />
      )}
      {dialog === "unlock" && (
        <UnlockModal
          onDone={() => setDialog(null)}
          onClose={() => {
            setDialog(null);
            setPending(null);
          }}
        />
      )}
      {dialog === "shortcuts" && <ShortcutsModal onClose={() => setDialog(null)} />}
      {gallery && editingTemplate === undefined && (
        <TemplateGallery
          custom={data.templates}
          onUse={(t) => {
            setGallery(false);
            newNote(t);
          }}
          onEdit={(t) => setEditingTemplate(t)}
          onDelete={(t) => store.deleteTemplate(t.id)}
          onClose={() => setGallery(false)}
        />
      )}
      {editingTemplate !== undefined && (
        <TemplateEditor
          initial={editingTemplate && editingTemplate.id === "" ? null : editingTemplate}
          prefill={editingTemplate && editingTemplate.id === "" ? editingTemplate : undefined}
          onSave={(t) => {
            store.saveTemplate(t);
            setEditingTemplate(undefined);
            setToast({ message: `Template “${t.name}” saved.` });
          }}
          onClose={() => setEditingTemplate(undefined)}
        />
      )}
      {toast && <Toast {...toast} onDone={closeToast} />}
    </div>
  );
}

function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const rows: [string, string[]][] = [
    ["New entry", ["Alt", "N"]],
    ["New from template", ["Alt", "T"]],
    ["Search", ["⌘/Ctrl", "K"]],
    ["Lock or remove lock", ["⌘/Ctrl", "L"]],
    ["Hide or unhide entry", ["⌘/Ctrl", "⇧", "H"]],
    ["Focus mode", ["⌘/Ctrl", "."]],
    ["Checklist", ["⌘/Ctrl", "⇧", "L"]],
    ["Bold / Italic / Underline", ["⌘/Ctrl", "B / I / U"]],
    ["This list", ["⌘/Ctrl", "/"]],
  ];
  return (
    <Modal
      title="Keyboard shortcuts"
      onClose={onClose}
      actions={
        <button className="btn ghost" onClick={onClose}>
          Done
        </button>
      }
    >
      <ul className="shortcut-list">
        {rows.map(([label, keys]) => (
          <li key={label}>
            <span>{label}</span>
            <span>
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
