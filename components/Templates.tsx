"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BUILTIN_TEMPLATES, expandTemplate, isBuiltin, PLACEHOLDERS } from "@/lib/templates";
import type { Template } from "@/lib/types";
import { htmlToLines, uid } from "@/lib/utils";
import { IconChecklist, IconHeading, IconList, IconNumbered, IconPencil, IconPlus, IconQuote, IconTrash } from "./Icons";
import { Modal } from "./Overlays";

/** Short text preview of a template, with placeholders filled in as they'd appear today. */
function previewLines(t: Template) {
  return htmlToLines(expandTemplate(t.content)).slice(0, 4);
}

/* ───────────── Gallery ───────────── */

export function TemplateGallery({
  custom,
  onUse,
  onEdit,
  onDelete,
  onClose,
}: {
  custom: Template[];
  onUse: (t: Template) => void;
  /** Open the editor: an existing template, a built-in to customize, or null for a new one. */
  onEdit: (t: Template | null) => void;
  onDelete: (t: Template) => void;
  onClose: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState<Template | null>(null);

  const Card = ({ t }: { t: Template }) => {
    const lines = useMemo(() => previewLines(t), [t]);
    const builtin = isBuiltin(t.id);
    return (
      <div className="tpl-card">
        <button className="tpl-main" onClick={() => onUse(t)}>
          <span className="tpl-name">{t.name}</span>
          <span className="tpl-preview">
            {lines.map((l, i) => (
              <span key={i} className={i === 0 ? "tpl-first" : ""}>
                {l}
              </span>
            ))}
          </span>
          <span className="tpl-use">Use template</span>
        </button>
        <div className="tpl-actions">
          <button className="icon-btn small" onClick={() => onEdit(t)} title={builtin ? "Customize" : "Edit"} aria-label={builtin ? `Customize ${t.name}` : `Edit ${t.name}`}>
            <IconPencil size={13} />
          </button>
          {!builtin && (
            <button className="icon-btn small" onClick={() => setConfirmDelete(t)} title="Delete" aria-label={`Delete ${t.name}`}>
              <IconTrash size={13} />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Modal
        title="Templates"
        className="wide"
        onClose={onClose}
        actions={
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        }
      >
        <p className="tpl-intro">
          Start an entry from a template. Dates and times fill in automatically.
        </p>
        <div className="tpl-section-head">
          <span>Your templates</span>
          <button className="btn ghost small-btn" onClick={() => onEdit(null)}>
            <IconPlus size={14} /> New template
          </button>
        </div>
        {custom.length ? (
          <div className="tpl-grid">
            {custom.map((t) => (
              <Card key={t.id} t={t} />
            ))}
          </div>
        ) : (
          <p className="tpl-empty">
            You haven’t made any yet. Create one here, or open any entry’s ⋯ menu and choose “Save as Template”.
          </p>
        )}
        <div className="tpl-section-head">
          <span>Starter templates</span>
        </div>
        <div className="tpl-grid">
          {BUILTIN_TEMPLATES.map((t) => (
            <Card key={t.id} t={t} />
          ))}
        </div>
      </Modal>
      {confirmDelete && (
        <Modal
          title={`Delete “${confirmDelete.name}”?`}
          onClose={() => setConfirmDelete(null)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  onDelete(confirmDelete);
                  setConfirmDelete(null);
                }}
              >
                Delete template
              </button>
            </>
          }
        >
          Entries you already made from it won’t change.
        </Modal>
      )}
    </>
  );
}

/* ───────────── Editor ───────────── */

type Fmt = "h2" | "check" | "ul" | "ol" | "quote";

export function TemplateEditor({
  initial,
  prefill,
  onSave,
  onClose,
}: {
  /** Existing template to edit. A built-in is saved as a new copy of your own. */
  initial: Template | null;
  /** Starting name and content for a brand-new template (used by “Save as Template”). */
  prefill?: Template;
  onSave: (t: Template) => void;
  onClose: () => void;
}) {
  const copying = !!initial && isBuiltin(initial.id);
  const [name, setName] = useState(
    initial ? (copying ? `${initial.name} (mine)` : initial.name) : (prefill?.name ?? ""),
  );
  const [err, setErr] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = initial?.content || prefill?.content || "<div><br></div>";
    try {
      document.execCommand("defaultParagraphSeparator", false, "div");
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const exec = (c: string, v?: string) => {
    ref.current?.focus();
    document.execCommand(c, false, v);
  };

  const block = () => {
    const n = window.getSelection()?.anchorNode;
    return n ? (n.nodeType === 1 ? (n as Element) : n.parentElement) : null;
  };

  const apply = (f: Fmt) => {
    if (f === "h2") exec("formatBlock", block()?.closest("h2") ? "div" : "h2");
    else if (f === "quote") exec("formatBlock", block()?.closest("blockquote") ? "div" : "blockquote");
    else if (f === "ol") exec("insertOrderedList");
    else if (f === "ul") {
      const ul = block()?.closest("ul");
      if (ul?.classList.contains("checklist")) ul.classList.remove("checklist");
      else exec("insertUnorderedList");
    } else {
      const ul = block()?.closest("ul");
      if (ul && !ul.classList.contains("checklist")) ul.classList.add("checklist");
      else if (ul) exec("insertUnorderedList");
      else {
        exec("insertUnorderedList");
        block()?.closest("ul")?.classList.add("checklist");
      }
    }
  };

  const save = () => {
    const html = ref.current?.innerHTML || "";
    if (!name.trim()) return setErr("Give your template a name.");
    if (!htmlToLines(html).length && !ref.current?.querySelector("li")) return setErr("Add some text to the template.");
    onSave({
      id: initial && !copying ? initial.id : uid(),
      name: name.trim().slice(0, 60),
      content: html,
      createdAt: initial && !copying ? initial.createdAt : Date.now(),
    });
  };

  const Tool = ({ f, label, children }: { f: Fmt; label: string; children: React.ReactNode }) => (
    <button type="button" className="tool" onMouseDown={(e) => e.preventDefault()} onClick={() => apply(f)} title={label} aria-label={label}>
      {children}
    </button>
  );

  return (
    <Modal
      title={initial && !copying ? "Edit template" : copying ? `Customize “${initial!.name}”` : prefill ? "Save as template" : "New template"}
      className="wide"
      onClose={onClose}
      actions={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" onClick={save}>
            Save template
          </button>
        </>
      }
    >
      <div className="tpl-editor">
        <input
          id="tpl-name"
          className="field"
          placeholder="Template name, e.g. Sunday reset"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setErr("");
          }}
          autoFocus={!initial}
        />
        <div className="tpl-toolbar">
          <Tool f="h2" label="Heading">
            <IconHeading />
          </Tool>
          <Tool f="check" label="Checklist">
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
          <span className="tpl-insert-label">Insert</span>
          {PLACEHOLDERS.map((p) => (
            <button
              key={p.token}
              type="button"
              className="tpl-token"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => exec("insertText", p.token)}
              title={`Fills in the ${p.label} when you use the template`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div
          ref={ref}
          className="editor tpl-body"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onInput={() => setErr("")}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          role="textbox"
          aria-multiline="true"
          aria-label="Template content"
        />
        <p className="tpl-hint">The first line becomes the entry’s title.</p>
        {err && <div className="form-error">{err}</div>}
      </div>
    </Modal>
  );
}

/* ───────────── Quick picks under a blank entry ───────────── */

export function TemplateStarter({
  custom,
  onUse,
  onBrowse,
}: {
  custom: Template[];
  onUse: (t: Template) => void;
  onBrowse: () => void;
}) {
  const picks = [...custom.slice(0, 3), ...BUILTIN_TEMPLATES].slice(0, 4);
  return (
    <div className="tpl-starter" aria-label="Start from a template">
      <span className="tpl-starter-label">Or start from a template</span>
      <div className="tpl-chips">
        {picks.map((t) => (
          <button key={t.id} className="tpl-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => onUse(t)}>
            {t.name}
          </button>
        ))}
        <button className="tpl-chip more" onMouseDown={(e) => e.preventDefault()} onClick={onBrowse}>
          All templates…
        </button>
      </div>
    </div>
  );
}
