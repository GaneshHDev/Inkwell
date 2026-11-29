"use client";

import { useEffect, useRef, useState } from "react";
import { MOODS, moodById } from "@/lib/moods";
import type { MoodId } from "@/lib/types";

export function MoodDot({ mood, size = 8 }: { mood: MoodId | null; size?: number }) {
  const m = moodById(mood);
  if (!m) return null;
  return (
    <span
      className="mood-dot"
      style={{ width: size, height: size, background: m.color }}
      title={m.label}
      aria-label={`Mood: ${m.label}`}
    />
  );
}

/** "How did this feel?" chip with a small popover of moods. */
export function MoodPicker({ mood, onChange }: { mood: MoodId | null; onChange: (m: MoodId | null) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = moodById(mood);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="mood-picker" ref={ref}>
      <button
        className={`mood-chip${current ? " set" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        style={current ? ({ "--mood": current.color } as React.CSSProperties) : undefined}
      >
        <span className="mood-chip-dot" />
        {current ? current.label : "Add mood"}
      </button>
      {open && (
        <div className="mood-pop" role="menu">
          {MOODS.map((m) => (
            <button
              key={m.id}
              role="menuitemradio"
              aria-checked={mood === m.id}
              className={`mood-opt${mood === m.id ? " on" : ""}`}
              style={{ "--mood": m.color } as React.CSSProperties}
              onClick={() => {
                onChange(mood === m.id ? null : m.id);
                setOpen(false);
              }}
            >
              <span className="mood-opt-dot" />
              {m.label}
            </button>
          ))}
          {mood && (
            <button
              className="mood-clear"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              Clear mood
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Row of mood dots used to filter the entry list. */
export function MoodFilter({ value, onChange }: { value: MoodId | null; onChange: (m: MoodId | null) => void }) {
  return (
    <div className="mood-filter" role="radiogroup" aria-label="Filter by mood">
      {MOODS.map((m) => (
        <button
          key={m.id}
          role="radio"
          aria-checked={value === m.id}
          className={`mf-dot${value === m.id ? " on" : ""}${value && value !== m.id ? " dim" : ""}`}
          style={{ "--mood": m.color } as React.CSSProperties}
          onClick={() => onChange(value === m.id ? null : m.id)}
          title={m.label}
          aria-label={m.label}
        />
      ))}
      {value && (
        <button className="mf-clear" onClick={() => onChange(null)}>
          {moodById(value)?.label} ×
        </button>
      )}
    </div>
  );
}
