"use client";

import { forwardRef, useEffect, useState } from "react";
import type { Folder, MoodId, Note } from "@/lib/types";
import { formatTime, monthLabel } from "@/lib/utils";
import { IconBack, IconClose, IconCompose, IconEyeOff, IconLock, IconSearch, IconSidebar, IconTemplate } from "./Icons";
import { MoodDot, MoodFilter } from "./Mood";
import { NOTE_MIME, dragState } from "./Sidebar";

interface Props {
  title: string;
  notes: Note[];
  folders: Folder[];
  selectedId: string | null;
  query: string;
  setQuery: (q: string) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onNoteMenu: (e: { clientX: number; clientY: number }, note: Note) => void;
  onBack: () => void;
  sidebarCollapsed: boolean;
  onShowSidebar: () => void;
  animKey: string;
  showFolder: boolean;
  display: (n: Note) => { title: string; preview: string; sealed: boolean };
  moodFilter: MoodId | null;
  setMoodFilter: (m: MoodId | null) => void;
  emptyHint: string;
  onTemplates: () => void;
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export const NoteList = forwardRef<HTMLInputElement, Props>(function NoteList(
  { title, notes, folders, selectedId, query, setQuery, onOpen, onNew, onNoteMenu, onBack, sidebarCollapsed, onShowSidebar, animKey, showFolder, display, moodFilter, setMoodFilter, emptyHint, onTemplates },
  searchRef,
) {
  // Re-render periodically so relative times ("Today", times) stay fresh.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const groups: { label: string; notes: Note[] }[] = [];
  for (const n of notes) {
    const label = monthLabel(n.createdAt, now);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.notes.push(n);
    else groups.push({ label, notes: [n] });
  }
  const folderName = (id: string | null) => folders.find((f) => f.id === id)?.name;

  let idx = 0;
  return (
    <section className="notelist">
      <header className="notelist-head">
        <div className="notelist-title-row">
          <button className="icon-btn mobile-only" onClick={onBack} aria-label="Back to folders">
            <IconBack />
          </button>
          {sidebarCollapsed && (
            <button className="icon-btn desktop-only" onClick={onShowSidebar} title="Show sidebar" aria-label="Show sidebar">
              <IconSidebar />
            </button>
          )}
          <div className="notelist-title">
            <h1>{query ? "Search" : title}</h1>
            <span>
              {notes.length} {notes.length === 1 ? "entry" : "entries"}
            </span>
          </div>
          <button className="icon-btn" onClick={onTemplates} title="New from template (Alt+T)" aria-label="New entry from a template">
            <IconTemplate size={17} />
          </button>
          <button className="icon-btn accent" onClick={onNew} title="New entry (Alt+N)" aria-label="New entry">
            <IconCompose size={18} />
          </button>
        </div>
        <label className="search">
          <IconSearch size={15} />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
                e.currentTarget.blur();
              }
              if (e.key === "Enter" && notes[0]) onOpen(notes[0].id);
            }}
            placeholder="Search your writing"
            aria-label="Search notes"
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <IconClose size={12} />
            </button>
          )}
        </label>
        <MoodFilter value={moodFilter} onChange={setMoodFilter} />
      </header>

      <div className="notelist-scroll" key={animKey}>
        {notes.length === 0 && (
          <div className="empty-state">
            {query ? (
              <>Nothing matches “{query}”.</>
            ) : moodFilter ? (
              <>No entries with this mood here.</>
            ) : (
              <>
                <p>{emptyHint}</p>
                <button className="btn ghost" onClick={onNew}>
                  Start a new entry
                </button>
              </>
            )}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.label} className="note-group">
            <div className="note-group-label">{g.label}</div>
            {g.notes.map((n) => {
              const i = idx++;
              const d = display(n);
              return (
                <div
                  key={n.id}
                  className={`note-row${n.id === selectedId ? " active" : ""}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }}
                  onClick={() => onOpen(n.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onNoteMenu(e, n);
                  }}
                  draggable
                  onDragStart={(e) => {
                    dragState.kind = "note";
                    dragState.id = n.id;
                    e.dataTransfer.setData(NOTE_MIME, n.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => (dragState.kind = null)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && onOpen(n.id)}
                >
                  <div className="note-date" aria-hidden="true">
                    <span className="nd-day">{new Date(n.createdAt).getDate()}</span>
                    <span className="nd-wk">
                      {new Date(n.createdAt).toLocaleDateString(undefined, { weekday: "short" })}
                    </span>
                  </div>
                  <div className="note-body">
                    <div className="note-row-title">
                      {n.locked && <IconLock size={12} className="row-lock" />}
                      <Highlight text={d.title || "Untitled entry"} q={query} />
                    </div>
                    <div className={`note-row-preview${d.sealed ? " sealed" : ""}`}>
                      <Highlight text={d.preview || "No additional text"} q={query} />
                    </div>
                    <div className="note-row-meta">
                      <MoodDot mood={n.mood} />
                      {n.hidden && <IconEyeOff size={11} />}
                      <span>{formatTime(n.createdAt)}</span>
                      {(query || showFolder) && folderName(n.folderId) && (
                        <>
                          <span className="meta-dot" />
                          <span>{folderName(n.folderId)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
});
