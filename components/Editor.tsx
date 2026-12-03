"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import type { MoodId, Note } from "@/lib/types";
import { moodById } from "@/lib/moods";
import { formatLongDate, formatTime, promptFor } from "@/lib/utils";
import { MoodPicker } from "./Mood";
import { CornerClock } from "./CornerClock";
import {
  IconBack,
  IconFocus,
  IconBold,
  IconChecklist,
  IconHeading,
  IconItalic,
  IconList,
  IconLock,
  IconMore,
  IconUnlock,
  IconNumbered,
  IconQuote,
  IconStrike,
  IconUnderline,
} from "./Icons";

const SAVE_DELAY = 400;
const EMPTY_HTML = "<div><br></div>";

interface Props {
  note: Note;
  /** The entry's HTML (decrypted, for locked entries). */
  content: string;
  /** Persist new HTML. Locked entries are encrypted before they're stored. */
  onSave: (id: string, html: string) => void;
  folderName: string;
  autoFocus: boolean;
  onBack: () => void;
  onMoveMenu: (e: { clientX: number; clientY: number }) => void;
  onMore: (e: { clientX: number; clientY: number }) => void;
  onToggleLock: () => void;
  onMood: (m: MoodId | null) => void;
  focus: boolean;
  onToggleFocus: () => void;
  /** Shown under a blank entry (template quick picks). */
  starter?: React.ReactNode;
}

type Fmt = "bold" | "italic" | "underline" | "strikeThrough" | "ul" | "ol" | "check" | "h2" | "quote";

export function Editor({
  note,
  content,
  onSave,
  folderName,
  autoFocus,
  onBack,
  onMoveMenu,
  onMore,
  onToggleLock,
  onMood,
  focus,
  onToggleFocus,
  starter,
}: Props) {
  const { data, setSettings } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const pending = useRef<{ id: string; html: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [empty, setEmpty] = useState(!content);
  const [active, setActive] = useState<Partial<Record<Fmt, boolean>>>({});
  const [typing, setTyping] = useState(false);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (p) onSave(p.id, p.html);
    setSaving(false);
  }, [onSave]);

  // Load the note into the editable surface whenever a different note opens.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = content || EMPTY_HTML;
    setEmpty(!el.textContent?.trim());
    if (autoFocus) {
      el.focus();
      const r = document.createRange();
      // From a template, start typing in its first blank line; otherwise at the end.
      const blank = Array.from(el.querySelectorAll(":scope > div, :scope > ul > li, :scope > ol > li"))
        .slice(1)
        .find((b) => !b.textContent?.trim());
      r.selectNodeContents(blank || el);
      r.collapse(blank ? true : false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
    return flush;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  // Pick up changes made elsewhere (another device), unless you're mid-edit here.
  useEffect(() => {
    const el = ref.current;
    if (!el || pending.current || document.activeElement === el) return;
    const current = el.innerHTML.replace(/ data-cur="[^"]*"/g, "");
    if ((content || "") !== current && !(content === "" && current === EMPTY_HTML)) {
      el.innerHTML = content || EMPTY_HTML;
      setEmpty(!el.textContent?.trim());
    }
  }, [content]);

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
    const html = el.innerHTML.replace(/ data-cur="[^"]*"/g, "");
    pending.current = { id: note.id, html: isEmpty ? "" : html };
    setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY);
  }, [note.id, flush]);

  const refreshActive = useCallback(() => {
    const el = ref.current;
    const sel = window.getSelection();
    if (!el || !sel?.anchorNode || !el.contains(sel.anchorNode)) return;
    const node = sel.anchorNode.nodeType === 1 ? (sel.anchorNode as Element) : sel.anchorNode.parentElement;
    // Mark the top-level block holding the caret, for focus mode's dimming.
    let top: Node | null = sel.anchorNode;
    while (top && top.parentNode !== el) top = top.parentNode;
    el.querySelectorAll(":scope > [data-cur]").forEach((b) => b !== top && b.removeAttribute("data-cur"));
    if (top instanceof HTMLElement && !top.hasAttribute("data-cur")) top.setAttribute("data-cur", "");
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

  const words = note.wordCount;
  const minutes = Math.max(1, Math.round(words / 200));

  return (
    <section
      className={`editor-pane${typing ? " typing" : ""}${focus ? " focus" : ""}`}
      onMouseMove={() => typing && setTyping(false)}
    >
      <header className="mobile-bar mobile-only">
        <button className="icon-btn" onClick={onBack} aria-label="Back to entries">
          <IconBack />
        </button>
      </header>

      <div className={`editor-stage cc-${data.settings.widgetCorner.startsWith("top") ? "top" : "bottom"}`}>
        <div
          className="editor-scroll"
          onMouseDown={(e) => {
            // Clicking the blank page around the text puts the cursor in the entry.
            const t = e.target as HTMLElement;
            if (t !== e.currentTarget && !t.classList.contains("editor-column")) return;
            const el = ref.current;
            if (!el) return;
            e.preventDefault();
            el.focus();
            const r = document.createRange();
            r.selectNodeContents(el);
            r.collapse(false);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(r);
          }}
        >
          <div className="editor-column" key={note.id}>
            <div className="print-meta">
              {formatLongDate(note.createdAt)} at {formatTime(note.createdAt)}
              {moodById(note.mood) ? ` · Feeling ${moodById(note.mood)!.label.toLowerCase()}` : ""}
            </div>
            <div className="eyebrow">
              <MoodPicker mood={note.mood} onChange={onMood} />
              {note.locked && (
                <span className="eyebrow-lock">
                  <IconLock size={12} /> Encrypted
                </span>
              )}
              <button
                className="eyebrow-folder"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onMoveMenu({ clientX: r.left, clientY: r.bottom + 6 });
                }}
                title="Move to folder"
              >
                {folderName}
              </button>
              {words > 0 && (
                <>
                  <span className="meta-dot" />
                  <span>
                    {words} {words === 1 ? "word" : "words"}
                  </span>
                  <span className="meta-dot" />
                  <span>{minutes} min read</span>
                </>
              )}
            </div>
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
              data-placeholder={promptFor(note.id)}
              role="textbox"
              aria-multiline="true"
              aria-label="Entry"
            />
            {empty && starter}
          </div>
        </div>

        <div className="pill" role="toolbar" aria-label="Formatting">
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
          <span className="tool-sep" />
          <button
            className={`tool${focus ? " on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleFocus}
            title="Focus mode (⌘/Ctrl + .)"
            aria-label="Focus mode"
            aria-pressed={focus}
          >
            <IconFocus />
          </button>
          <button
            className={`tool${note.locked ? " on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              flush();
              onToggleLock();
            }}
            title={note.locked ? "Remove lock" : "Lock entry (⌘/Ctrl + L)"}
            aria-label={note.locked ? "Remove lock" : "Lock entry"}
          >
            {note.locked ? <IconLock /> : <IconUnlock />}
          </button>
          <button
            className="tool"
            onClick={(e) => {
              flush();
              const r = e.currentTarget.getBoundingClientRect();
              onMore({ clientX: r.left - 150, clientY: r.top - 8 });
            }}
            title="More"
            aria-label="More actions"
          >
            <IconMore />
          </button>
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
