"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StoreProvider, useStore } from "@/lib/store";
import type { Folder, Note, View } from "@/lib/types";
import { htmlToLines } from "@/lib/utils";
import { Editor } from "./Editor";
import { IconCompose, IconFolder, IconFolderPlus, IconNotes, IconPencil, IconTrash } from "./Icons";
import { NoteList } from "./NoteList";
import { ContextMenu, MenuItem, Modal, Toast } from "./Overlays";
import { Sidebar } from "./Sidebar";

type MobileView = "sidebar" | "list" | "editor";

export default function InkwellApp() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const store = useStore();
  const { data, ready } = store;
  const [view, setView] = useState<View>({ type: "all" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNew, setFocusNew] = useState(false);
  const [query, setQuery] = useState("");
  const [editingFolder, setEditingFolder] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [confirm, setConfirm] = useState<Folder | null>(null);
  const [toast, setToast] = useState<{ message: string; action?: string; onAction?: () => void } | null>(null);
  const [mobile, setMobile] = useState<MobileView>("list");
  const [focus, setFocus] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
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

  // If the current folder disappears (deleted), fall back to All Notes.
  useEffect(() => {
    if (view.type === "folder" && ready && !data.folders.some((f) => f.id === view.id)) setView({ type: "all" });
  }, [data.folders, view, ready]);

  const visibleNotes = useMemo(() => {
    let list = data.notes;
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((n) => (n.title + "\n" + htmlToLines(n.content).join("\n")).toLowerCase().includes(q));
    } else if (view.type === "folder") {
      list = list.filter((n) => n.folderId === view.id);
    }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  }, [data.notes, view, query]);

  const selected = data.notes.find((n) => n.id === selectedId) || null;

  // Pick a sensible note when the visible list changes and nothing valid is selected.
  useEffect(() => {
    if (!ready) return;
    if (selectedId && visibleNotes.some((n) => n.id === selectedId)) return;
    if (selectedId && query) return;
    setSelectedId(visibleNotes[0]?.id ?? null);
    setFocusNew(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, view, visibleNotes.length]);

  /** Quietly discard a note that was created but never written in. */
  const discardIfEmpty = useCallback(
    (id: string | null) => {
      if (!id) return;
      const n = data.notes.find((x) => x.id === id);
      if (n && !n.content && !n.title) store.deleteNote(id);
    },
    [data.notes, store],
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

  const newNote = useCallback(() => {
    discardIfEmpty(selectedId);
    const folderId = view.type === "folder" ? view.id : null;
    const id = store.createNote(folderId);
    setQuery("");
    setSelectedId(id);
    setFocusNew(true);
    setMobile("editor");
  }, [view, store, selectedId, discardIfEmpty]);

  const selectView = (v: View) => {
    discardIfEmpty(selectedId);
    setView(v);
    setQuery("");
    setSelectedId(null);
    setMobile("list");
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
      if (note.content)
        setToast({
          message: `Deleted “${note.title || "New Note"}”`,
          action: "Undo",
          onAction: () => {
            store.restoreNote(note);
            setSelectedId(note.id);
          },
        });
    },
    [visibleNotes, store, selectedId],
  );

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

  const folderMenu = (e: { clientX: number; clientY: number }, f: Folder) =>
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "New Note Here", icon: <IconCompose size={14} />, onSelect: () => {
          setView({ type: "folder", id: f.id });
          const id = store.createNote(f.id);
          setSelectedId(id);
          setFocusNew(true);
          setMobile("editor");
        } },
        { label: "New Subfolder", icon: <IconFolderPlus size={14} />, onSelect: () => newFolder(f.id) },
        { label: "Rename", icon: <IconPencil size={14} />, onSelect: () => setEditingFolder(f.id) },
        ...(f.parentId
          ? [{ label: "Move to Top Level", icon: <IconFolder size={14} />, onSelect: () => store.moveFolder(f.id, null) }]
          : []),
        { separator: true, label: "" },
        { label: "Delete Folder", icon: <IconTrash size={14} />, danger: true, onSelect: () => setConfirm(f) },
      ],
    });

  const noteMenu = (e: { clientX: number; clientY: number }, n: Note) =>
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        ...moveMenuItems(n),
        { separator: true, label: "" },
        { label: "Delete Note", icon: <IconTrash size={14} />, danger: true, onSelect: () => deleteNote(n) },
      ],
    });

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.altKey && !mod && e.code === "KeyN") {
        e.preventDefault();
        newNote();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMobile("list");
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (mod && e.key === ".") {
        e.preventDefault();
        setFocus((f) => !f);
      } else if (e.key === "Escape" && focus && !document.querySelector(".menu, .modal")) {
        setFocus(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newNote, focus]);

  if (!ready) return <div className="boot" />;

  const viewTitle = view.type === "all" ? "All Notes" : data.folders.find((f) => f.id === view.id)?.name || "Notes";
  const collapsed = data.settings.sidebarCollapsed;

  return (
    <div className={`app m-${mobile}${collapsed ? " sidebar-collapsed" : ""}${focus && selected ? " focus-mode" : ""}`}>
      <div className="pane pane-sidebar">
        <Sidebar
          view={view}
          onSelect={selectView}
          editingId={editingFolder}
          setEditingId={setEditingFolder}
          onFolderMenu={folderMenu}
          onNewFolder={() => newFolder(null)}
          onCollapse={() => store.setSettings({ sidebarCollapsed: true })}
        />
      </div>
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
          onNoteMenu={noteMenu}
          onBack={() => setMobile("sidebar")}
          sidebarCollapsed={collapsed}
          onShowSidebar={() => store.setSettings({ sidebarCollapsed: false })}
          animKey={view.type === "all" ? "all" : view.id}
          showFolder={view.type === "all"}
        />
      </div>
      <div className="pane pane-editor">
        {selected ? (
          <Editor
            key={selected.id}
            note={selected}
            folderName={folderPath(selected.folderId) || "No folder"}
            autoFocus={focusNew}
            onBack={() => {
              discardIfEmpty(selected.id);
              setMobile("list");
            }}
            onDelete={() => deleteNote(selected)}
            onMoveMenu={(e) => setMenu({ x: e.clientX, y: e.clientY, items: moveMenuItems(selected) })}
            focus={focus}
            onToggleFocus={() => setFocus((f) => !f)}
          />
        ) : (
          <div className="editor-empty">
            <div className="editor-empty-inner">
              <div className="brand-mark large" />
              <p>Pick an entry, or start a fresh page.</p>
              <button className="btn" onClick={newNote}>
                New entry
              </button>
              <div className="shortcut-hints">
                <span><kbd>Alt</kbd><kbd>N</kbd> new note</span>
                <span><kbd>⌘/Ctrl</kbd><kbd>K</kbd> search</span>
                <span><kbd>⌘/Ctrl</kbd><kbd>.</kbd> focus</span>
              </div>
            </div>
          </div>
        )}
      </div>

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
          Its notes and subfolders won’t be deleted. They’ll move up to{" "}
          {confirm.parentId ? `“${folderPath(confirm.parentId)}”` : "All Notes"}.
        </Modal>
      )}
      {toast && <Toast {...toast} onDone={closeToast} />}
    </div>
  );
}
