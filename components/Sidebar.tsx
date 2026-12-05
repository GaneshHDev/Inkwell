"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { greeting } from "@/lib/utils";
import { isDescendant, useStore } from "@/lib/store";
import type { Folder, View } from "@/lib/types";
import {
  IconChevron,
  IconEyeOff,
  IconFolder,
  IconFolderPlus,
  IconKeyboard,
  IconLock,
  IconLogout,
  IconMore,
  IconNotes,
  IconSidebar,
  IconSpark,
  IconTemplate,
  IconUnlock,
} from "./Icons";
import type { SyncStatus } from "@/lib/sync";

export const NOTE_MIME = "application/x-inkwell-note";
export const FOLDER_MIME = "application/x-inkwell-folder";

/** Shared drag state: dataTransfer contents can't be read during dragover. */
export const dragState: { kind: "note" | "folder" | null; id: string | null } = { kind: null, id: null };

interface Props {
  view: View;
  onSelect: (v: View) => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  onFolderMenu: (e: { clientX: number; clientY: number }, folder: Folder) => void;
  onNewFolder: () => void;
  onCollapse: () => void;
  streak: number;
  vaultUnlocked: boolean;
  onLockNow: () => void;
  onLockNote: (id: string) => void;
  onShortcuts: () => void;
  account: { email: string; status: SyncStatus; onSignOut: () => void } | null;
  onAccountMenu: (e: { clientX: number; clientY: number }) => void;
  onTemplates: () => void;
  memory: { label: string; title: string; id: string; count: number } | null;
  onOpenMemory: (id: string) => void;
}

const STATUS_LABEL: Record<SyncStatus, string> = {
  syncing: "Syncing…",
  synced: "Synced",
  offline: "Offline · changes saved here",
  error: "Sync paused · retrying",
};

export function Sidebar({
  view,
  onSelect,
  editingId,
  setEditingId,
  onFolderMenu,
  onNewFolder,
  onCollapse,
  streak,
  vaultUnlocked,
  onLockNow,
  onLockNote,
  onShortcuts,
  account,
  onAccountMenu,
  onTemplates,
  memory,
  onOpenMemory,
}: Props) {
  const { data, moveNote, moveFolder, renameFolder, setHidden } = useStore();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    c.__all = 0;
    c.__hidden = 0;
    c.__locked = 0;
    for (const n of data.notes) {
      if (n.hidden) {
        c.__hidden++;
        continue;
      }
      c.__all++;
      if (n.locked) c.__locked++;
      if (n.folderId) c[n.folderId] = (c[n.folderId] || 0) + 1;
    }
    return c;
  }, [data.notes]);

  const childrenOf = useMemo(() => {
    const m = new Map<string | null, Folder[]>();
    for (const f of data.folders) {
      const k = f.parentId && data.folders.some((p) => p.id === f.parentId) ? f.parentId : null;
      m.set(k, [...(m.get(k) || []), f]);
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return m;
  }, [data.folders]);

  // Expand ancestors when a folder is being edited (e.g. a new subfolder).
  useEffect(() => {
    if (!editingId) return;
    const f = data.folders.find((x) => x.id === editingId);
    if (f?.parentId) setCollapsed((c) => ({ ...c, [f.parentId!]: false }));
  }, [editingId, data.folders]);

  const specialDrop = (kind: "hidden" | "locked") => ({
    onDragOver: (e: React.DragEvent) => {
      if (dragState.kind !== "note") return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropTarget !== kind) setDropTarget(kind);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropTarget(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      const id = e.dataTransfer.getData(NOTE_MIME);
      if (!id) return;
      if (kind === "hidden") setHidden(id, true);
      else onLockNote(id);
      dragState.kind = null;
    },
  });

  const canDrop = (targetId: string | null) => {
    if (dragState.kind === "note") return true;
    if (dragState.kind === "folder" && dragState.id) {
      if (targetId === null) return true;
      return !isDescendant(data.folders, targetId, dragState.id);
    }
    return false;
  };

  const dropProps = (targetId: string | null, key: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop(targetId)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropTarget !== key) setDropTarget(key);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropTarget(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropTarget(null);
      const noteId = e.dataTransfer.getData(NOTE_MIME);
      const folderId = e.dataTransfer.getData(FOLDER_MIME);
      if (noteId) moveNote(noteId, targetId);
      else if (folderId && folderId !== targetId) {
        moveFolder(folderId, targetId);
        if (targetId) setCollapsed((c) => ({ ...c, [targetId]: false }));
      }
      dragState.kind = null;
    },
  });

  const renderFolder = (f: Folder, depth: number): React.ReactNode => {
    const kids = childrenOf.get(f.id) || [];
    const open = !collapsed[f.id];
    const active = view.type === "folder" && view.id === f.id;
    return (
      <li key={f.id}>
        <div
          className={`side-item${active ? " active" : ""}${dropTarget === f.id ? " drop" : ""}`}
          style={{ paddingLeft: 10 + depth * 16 }}
          onClick={() => onSelect({ type: "folder", id: f.id })}
          onDoubleClick={() => setEditingId(f.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            onFolderMenu(e, f);
          }}
          draggable={editingId !== f.id}
          onDragStart={(e) => {
            dragState.kind = "folder";
            dragState.id = f.id;
            e.dataTransfer.setData(FOLDER_MIME, f.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragEnd={() => {
            dragState.kind = null;
            setDropTarget(null);
          }}
          {...dropProps(f.id, f.id)}
        >
          <button
            className={`disclosure${open ? " open" : ""}${kids.length ? "" : " empty"}`}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((c) => ({ ...c, [f.id]: open }));
            }}
            tabIndex={kids.length ? 0 : -1}
            aria-label={open ? "Collapse folder" : "Expand folder"}
          >
            <IconChevron size={12} />
          </button>
          <IconFolder className="side-icon" />
          {editingId === f.id ? (
            <RenameInput
              initial={f.name}
              onDone={(name) => {
                if (name !== null) renameFolder(f.id, name);
                setEditingId(null);
              }}
            />
          ) : (
            <span className="side-label">{f.name}</span>
          )}
          <span className="side-count">{counts[f.id] || ""}</span>
          <button
            className="side-more"
            aria-label="Folder options"
            onClick={(e) => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              onFolderMenu({ clientX: r.left, clientY: r.bottom + 4 }, f);
            }}
          >
            <IconMore size={14} />
          </button>
        </div>
        {kids.length > 0 && (
          <div className={`side-children${open ? " open" : ""}`}>
            <ul>{kids.map((k) => renderFolder(k, depth + 1))}</ul>
          </div>
        )}
      </li>
    );
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="brand">
          <span className="brand-mark" />
          Inkwell
        </div>
        <button className="icon-btn" onClick={onCollapse} title="Hide sidebar" aria-label="Hide sidebar">
          <IconSidebar />
        </button>
      </div>

      <div className="greeting">
        <div className="greeting-hello">{greeting()}</div>
        <div className="greeting-date">
          {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        </div>
        {memory && (
          <button className="memory-chip" onClick={() => onOpenMemory(memory.id)} title={`Open “${memory.title}”`}>
            <IconSpark size={13} />
            <span>
              <b>{memory.label}:</b> {memory.title}
            </span>
            {memory.count > 1 && <em>+{memory.count - 1}</em>}
          </button>
        )}
      </div>

      <nav className="sidebar-scroll">
        <div
          className={`side-item${view.type === "all" ? " active" : ""}${dropTarget === "__all" ? " drop" : ""}`}
          onClick={() => onSelect({ type: "all" })}
          {...dropProps(null, "__all")}
        >
          <span className="disclosure empty" />
          <IconNotes className="side-icon" />
          <span className="side-label">All Notes</span>
          <span className="side-count">{counts.__all || ""}</span>
        </div>
        <div
          className={`side-item${view.type === "streak" ? " active" : ""}`}
          onClick={() => onSelect({ type: "streak" })}
        >
          <span className="disclosure empty" />
          <IconSpark className="side-icon" />
          <span className="side-label">Writing streak</span>
          {streak > 0 && <span className="streak-badge">{streak}</span>}
        </div>
        <div className="side-item" onClick={onTemplates} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onTemplates()}>
          <span className="disclosure empty" />
          <IconTemplate className="side-icon" />
          <span className="side-label">Templates</span>
        </div>

        <div className={`side-heading${dropTarget === "__root" ? " drop" : ""}`} {...dropProps(null, "__root")}>
          <span>Folders</span>
          <button className="icon-btn small" onClick={onNewFolder} title="New folder" aria-label="New folder">
            <IconFolderPlus size={15} />
          </button>
        </div>
        <ul className="folder-tree">{(childrenOf.get(null) || []).map((f) => renderFolder(f, 0))}</ul>
        {data.folders.length === 0 && (
          <button className="side-empty" onClick={onNewFolder}>
            Create your first folder
          </button>
        )}

        <div className="side-heading">
          <span>Private</span>
          {vaultUnlocked && (
            <button className="lock-now" onClick={onLockNow} title="Lock all locked entries now">
              <IconUnlock size={13} /> Lock now
            </button>
          )}
        </div>
        <div
          className={`side-item${view.type === "hidden" ? " active" : ""}${dropTarget === "hidden" ? " drop" : ""}`}
          onClick={() => onSelect({ type: "hidden" })}
          {...specialDrop("hidden")}
        >
          <span className="disclosure empty" />
          <IconEyeOff className="side-icon muted-icon" />
          <span className="side-label">Hidden</span>
          <span className="side-count">{counts.__hidden || ""}</span>
        </div>
        <div
          className={`side-item${view.type === "locked" ? " active" : ""}${dropTarget === "locked" ? " drop" : ""}`}
          onClick={() => onSelect({ type: "locked" })}
          {...specialDrop("locked")}
        >
          <span className="disclosure empty" />
          <IconLock className="side-icon muted-icon" />
          <span className="side-label">Locked</span>
          <span className="side-count">{counts.__locked || ""}</span>
        </div>
      </nav>

      <footer className="side-foot">
        {account ? (
          <>
            <div className="account">
              <div className="account-email" title={account.email}>
                {account.email}
              </div>
              <div className={`sync-status s-${account.status}`}>
                <span className="sync-dot" />
                {STATUS_LABEL[account.status]}
              </div>
            </div>
            <button
              className="icon-btn small"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                onAccountMenu({ clientX: r.left, clientY: r.top - 8 });
              }}
              title="Account"
              aria-label="Account options"
            >
              <IconMore size={15} />
            </button>
            <button className="icon-btn small" onClick={account.onSignOut} title="Sign out" aria-label="Sign out">
              <IconLogout size={15} />
            </button>
          </>
        ) : (
          <>
            <div className="account">
              <div className="sync-status s-offline">
                <span className="sync-dot" />
                Saved on this device
              </div>
            </div>
            <button className="icon-btn small" onClick={onShortcuts} title="Keyboard shortcuts" aria-label="Keyboard shortcuts">
              <IconKeyboard size={15} />
            </button>
          </>
        )}
      </footer>
    </aside>
  );
}

function RenameInput({ initial, onDone }: { initial: string; onDone: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      className="rename-input"
      defaultValue={initial}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      aria-label="Folder name"
    />
  );
}
