"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Corner } from "@/lib/types";
import { formatLongDate, formatRelative, formatTime } from "@/lib/utils";

const MARGIN = 16;
/** Bottom corners sit above the floating toolbar. */
const BOTTOM_MARGIN = 72;

interface Props {
  corner: Corner;
  onCornerChange: (c: Corner) => void;
  createdAt: number;
  updatedAt: number;
  saving: boolean;
}

/**
 * A small floating stamp showing when the note was written and last edited.
 * Drag it anywhere; on release it glides to the nearest corner.
 */
export function CornerClock({ corner, onCornerChange, createdAt, updatedAt, saving }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ cw: 0, ch: 0, w: 0, h: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => setNow(Date.now()), [updatedAt]);

  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const measure = () =>
      setBox({ cw: parent.clientWidth, ch: parent.clientHeight, w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cornerPos = (c: Corner) => ({
    x: c.endsWith("left") ? MARGIN : box.cw - box.w - MARGIN,
    y: c.startsWith("top") ? MARGIN : box.ch - box.h - BOTTOM_MARGIN,
  });
  const pos = drag ?? cornerPos(corner);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = cornerPos(corner);
    start.current = { px: e.clientX, py: e.clientY, x: p.x, y: p.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.px;
    const dy = e.clientY - s.py;
    if (!s.moved && Math.hypot(dx, dy) < 4) return;
    s.moved = true;
    setDrag({
      x: Math.max(0, Math.min(box.cw - box.w, s.x + dx)),
      y: Math.max(0, Math.min(box.ch - box.h, s.y + dy)),
    });
  };
  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    if (!s?.moved || !drag) {
      setDrag(null);
      return;
    }
    const cx = drag.x + box.w / 2;
    const cy = drag.y + box.h / 2;
    const next = `${cy < box.ch / 2 ? "top" : "bottom"}-${cx < box.cw / 2 ? "left" : "right"}` as Corner;
    setDrag(null);
    onCornerChange(next);
  };

  return (
    <div
      ref={ref}
      className={`corner-clock${drag ? " dragging" : ""}${box.cw ? " ready" : ""}`}
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title="Drag to any corner"
      aria-label={`Created ${formatLongDate(createdAt)} at ${formatTime(createdAt)}. Last edited ${formatRelative(updatedAt, now)}.`}
    >
      <div className="cc-date">{formatLongDate(createdAt)}</div>
      <div className="cc-meta">
        <span>{formatTime(createdAt)}</span>
        {(saving || updatedAt - createdAt >= 1500) && (
          <>
            <span className="cc-dot" />
            <span className={saving ? "cc-saving" : ""}>
              {saving ? "Saving…" : `Edited ${formatRelative(updatedAt, now)}`}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
