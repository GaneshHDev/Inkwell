"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";
import { CornerClock } from "./CornerClock";
import {
  IconBack,
  IconBold,
  IconChecklist,
  IconHeading,
  IconItalic,
  IconList,
  IconMove,
  IconNumbered,
  IconQuote,
  IconStrike,
  IconTrash,
  IconUnderline,
} from "./Icons";

const SAVE_DELAY = 400;
const EMPTY_HTML = "<div><br></div>";

interface Props {
  note: Note;
  folderName: string;
  autoFocus: boolean;
  onBack: () => void;
  onDelete: () => void;
  onMoveMenu: (e: { clientX: number; clientY: number }) => void;
}

type Fmt = "bold" | "italic" | "underline" | "strikeThrough" | "ul" | "ol" | "check" | "h2" | "quote";

export function Editor({ note, folderName, autoFocus, onBack, onDelete, onMoveMenu }: Props) {
  const { data, updateNote, setSettings } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const pending = useRef<{ id: string; html: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [empty, setEmpty] = useState(!note.content);
  const [active, setActive] = useState<Partial<Record<Fmt, boolean>>>({});
  const [typing, setTyping] = useState(false);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (p) updateNote(p.id, p.html);
    setSaving(false);
  }, [updateNote]);

  // Load the note into the editable surface whenever a different note opens.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = note.content || EMPTY_HTML;
    setEmpty(!el.textContent?.trim());
    if (autoFocus) {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
    return flush;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "div");
    } catch {}
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [flush]);

  const schedule = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    // Keep at least one block so the first line is always styled as the title.
    if (!el.firstChild) el.innerHTML = EMPTY_HTML;
    const isEmpty = !el.textContent?.trim() && !el.querySelector("li");
    setEmpty(isEmpty);
    pending.current = { id: note.id, html: isEmpty ? "" : el.innerHTML };
    setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }, [note.id, flush]);

  const refreshActive = useCallback(() => {
    const el = ref.current;
    const sel = window.getSelection();
    if (!el || !sel?.anchorNode || !el.contains(sel.anchorNode)) return;
    const node = sel.anchorNode.nodeType === 1 ? (sel.anchorNode as Element) : sel.anchorNode.parentElement;
    const ul = node?.closest("ul");
    // Read formatting from the DOM, not queryCommandState: CSS-only styling
    // (bold titles, struck-through checklist items) would otherwise read as active.
    const has = (sel: string) => !!node?.closest(sel);
    setActive({
      bold: has("b, strong"),
      italic: has("i, em"),
      underline: has("u"),
      strikeThrough: has("s, strike, del"),
      ul: !!ul && !ul.classList.contains("checklist"),
      check: !!ul?.classList.contains("checklist"),
      ol: !!node?.closest("ol"),
      h2: !!node?.closest("h2"),
      quote: !!node?.closest("blockquote"),
    });
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshActive);
    return () => document.removeEventListener("selectionchange", refreshActive);
  }, [refreshActive]);

  const currentBlock = () => {
    const sel = window.getSelection();
    const n = sel?.anchorNode;
    if (!n) return null;
    return n.nodeType === 1 ? (n as Element) : n.parentElement;
  };

  const apply = (f: Fmt) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const exec = (c: string, v?: string) => document.execCommand(c, false, v);
    switch (f) {
      case "bold":
      case "italic":
      case "underline":
      case "strikeThrough":
        exec(f);
        break;
      case "h2":
        exec("formatBlock", currentBlock()?.closest("h2") ? "div" : "h2");
        break;
      case "quote":
        exec("formatBlock", currentBlock()?.closest("blockquote") ? "div" : "blockquote");
        break;
      case "ol":
        exec("insertOrderedList");
        break;
      case "ul": {
        const ul = currentBlock()?.closest("ul");
        if (ul?.classList.contains("checklist")) ul.classList.remove("checklist");
        else exec("insertUnorderedList");
        break;
      }
      case "check": {
        const ul = currentBlock()?.closest("ul");
        if (ul && !ul.classList.contains("checklist")) ul.classList.add("checklist");
        else if (ul) exec("insertUnorderedList");
        else {
          exec("insertUnorderedList");
          currentBlock()?.closest("ul")?.classList.add("checklist");
        }
        break;
      }
    }
    refreshActive();
    schedule();
  };

  const onClick = (e: React.MouseEvent) => {
    const li = (e.target as Element).closest?.("ul.checklist > li") as HTMLLIElement | null;
    if (!li) return;
    const x = e.clientX - li.getBoundingClientRect().left;
    if (x < 26) {
      e.preventDefault();
      if (li.dataset.checked === "true") delete li.dataset.checked;
      else li.dataset.checked = "true";
      schedule();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    setTyping(true);
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.shiftKey && e.code === "KeyL") {
      e.preventDefault();
      apply("check");
    }
    if (e.key === "Enter") {
      // A new checklist item shouldn't inherit the "done" state of the previous one.
      requestAnimationFrame(() => {
        const li = currentBlock()?.closest("ul.checklist > li") as HTMLLIElement | null;
        if (li && !li.textContent?.trim()) delete li.dataset.checked;
      });
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    document.execCommand("insertText", false, text);
  };

  const Tool = ({ f, label, children }: { f: Fmt; label: string; children: React.ReactNode }) => (
    <button
      className={`tool${active[f] ? " on" : ""}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => apply(f)}
      title={label}
      aria-label={label}
      aria-pressed={!!active[f]}
    >
      {children}
    </button>
  );

  return (
    <section className={`editor-pane${typing ? " typing" : ""}`} onMouseMove={() => typing && setTyping(false)}>
      <header className="toolbar">
        <button className="icon-btn mobile-only" onClick={onBack} aria-label="Back to notes">
          <IconBack />
        </button>
        <div className="tools" role="toolbar" aria-label="Formatting">
          <Tool f="h2" label="Heading">
            <IconHeading />
          </Tool>
          <Tool f="bold" label="Bold (⌘B)">
            <IconBold />
          </Tool>
          <Tool f="italic" label="Italic (⌘I)">
            <IconItalic />
          </Tool>
          <Tool f="underline" label="Underline (⌘U)">
            <IconUnderline />
          </Tool>
          <Tool f="strikeThrough" label="Strikethrough">
            <IconStrike />
          </Tool>
          <span className="tool-sep" />
          <Tool f="check" label="Checklist (⌘⇧L)">
            <IconChecklist />
          </Tool>
          <Tool f="ul" label="Bulleted list">
            <IconList />
          </Tool>
          <Tool f="ol" label="Numbered list">
            <IconNumbered />
          </Tool>
          <Tool f="quote" label="Quote">
            <IconQuote />
          </Tool>
        </div>
        <div className="toolbar-right">
          <button
            className="folder-chip"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onMoveMenu({ clientX: r.left, clientY: r.bottom + 6 });
            }}
            title="Move to folder"
          >
            <IconMove size={14} />
            <span>{folderName}</span>
          </button>
          <button className="icon-btn" onClick={onDelete} title="Delete note" aria-label="Delete note">
            <IconTrash />
          </button>
        </div>
      </header>

      <div className={`editor-stage cc-${data.settings.widgetCorner.startsWith("top") ? "top" : "bottom"}`}>
        <div className="editor-scroll">
          <div className="editor-column" key={note.id}>
            <div
              ref={ref}
              className={`editor${empty ? " is-empty" : ""}`}
              contentEditable
              suppressContentEditableWarning
              spellCheck
              onInput={schedule}
              onBlur={flush}
              onClick={onClick}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              data-placeholder="Start writing…"
              role="textbox"
              aria-multiline="true"
              aria-label="Note"
            />
          </div>
        </div>
        <CornerClock
          corner={data.settings.widgetCorner}
          onCornerChange={(c) => setSettings({ widgetCorner: c })}
          createdAt={note.createdAt}
          updatedAt={note.updatedAt}
          saving={saving}
        />
      </div>
    </section>
  );
}
