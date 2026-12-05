"use client";

import { useMemo, useRef, useState } from "react";
import { MOODS } from "@/lib/moods";
import type { Memory } from "@/lib/lookback";
import type { AppData, Note } from "@/lib/types";
import { MoodDot } from "./Mood";
import { dayKey } from "@/lib/utils";
import { IconBack, IconCompose, IconSpark } from "./Icons";

const DAY = 86400000;

function level(words: number, entries: number) {
  if (words <= 0 && entries <= 0) return 0;
  if (words < 150) return 1;
  if (words < 400) return 2;
  if (words < 800) return 3;
  return 4;
}

const startOfDay = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Step whole calendar days (safe across DST changes). */
const addDays = (ts: number, n: number) => {
  const d = new Date(ts);
  d.setDate(d.getDate() + n);
  return d.getTime();
};

export function computeStreaks(activity: AppData["activity"], today = Date.now()) {
  const written = new Set(
    Object.entries(activity)
      .filter(([, v]) => v.words > 0 || v.notes.length > 0)
      .map(([k]) => k),
  );
  // The streak stays alive through today even before you've written.
  let cur = 0;
  let t = startOfDay(today);
  if (!written.has(dayKey(t))) t = addDays(t, -1);
  while (written.has(dayKey(t))) {
    cur++;
    t = addDays(t, -1);
  }
  const keys = Array.from(written).sort();
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const k of keys) {
    const [y, m, d] = k.split("-").map(Number);
    const ts = new Date(y, m - 1, d).getTime();
    run = prev !== null && dayKey(addDays(prev, 1)) === k ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = ts;
  }
  return { current: cur, longest, total: written.size, wroteToday: written.has(dayKey(today)) };
}

interface Props {
  data: AppData;
  onBack: () => void;
  onWrite: () => void;
  memories: Memory[];
  display: (n: Note) => { title: string; preview: string; sealed: boolean };
  onOpen: (id: string) => void;
}

export function Insights({ data, onBack, onWrite, memories, display, onOpen }: Props) {
  const now = Date.now();
  const years = useMemo(() => {
    const ys = new Set<number>([new Date(now).getFullYear()]);
    for (const k of Object.keys(data.activity)) ys.add(Number(k.slice(0, 4)));
    return Array.from(ys).sort((a, b) => b - a);
  }, [data.activity, now]);
  const [period, setPeriod] = useState<"past" | number>("past");
  const [tip, setTip] = useState<{ key: string; x: number; y: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => computeStreaks(data.activity, now), [data.activity, now]);

  const grid = useMemo(() => {
    const today = startOfDay(now);
    let from: number;
    let to: number;
    if (period === "past") {
      to = today;
      from = addDays(today, -364);
    } else {
      from = new Date(period, 0, 1).getTime();
      to = new Date(period, 11, 31).getTime();
    }
    // Pad to whole weeks starting on Sunday.
    const first = addDays(from, -new Date(from).getDay());
    const cells: { key: string; ts: number; lvl: number; out: boolean; future: boolean }[] = [];
    let words = 0;
    let days = 0;
    for (let t = first; t <= to || new Date(t).getDay() !== 0; t = addDays(t, 1)) {
      const key = dayKey(t);
      const a = data.activity[key];
      const out = t < from || t > to;
      const future = t > today;
      const lvl = out || future ? 0 : level(a?.words || 0, a?.notes.length || 0);
      if (!out && a && lvl > 0) {
        words += a.words;
        days++;
      }
      cells.push({ key, ts: t, lvl, out, future });
    }
    const weeks = Math.ceil(cells.length / 7);
    const months: { col: number; label: string }[] = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const firstIn = cells.slice(w * 7, w * 7 + 7).find((x) => !x.out);
      if (!firstIn) continue;
      const m = new Date(firstIn.ts).getMonth();
      if (m === lastMonth) continue;
      lastMonth = m;
      // Drop a leading partial-month label that would collide with the next one.
      if (months.length === 1 && w - months[0].col < 3) months.pop();
      months.push({ col: w, label: new Date(firstIn.ts).toLocaleDateString(undefined, { month: "short" }) });
    }
    return { cells, weeks, months, words, days, from, to };
  }, [data.activity, period, now]);

  const moodCounts = useMemo(() => {
    const c: Record<string, number> = {};
    let total = 0;
    for (const n of data.notes) {
      if (!n.mood || n.createdAt < grid.from || n.createdAt > grid.to + DAY) continue;
      c[n.mood] = (c[n.mood] || 0) + 1;
      total++;
    }
    return { c, total };
  }, [data.notes, grid.from, grid.to]);

  const tipData = tip ? data.activity[tip.key] : null;

  return (
    <section className="insights">
      <header className="insights-head">
        <button className="icon-btn mobile-only" onClick={onBack} aria-label="Back">
          <IconBack />
        </button>
        <div>
          <h1>Writing streak</h1>
          <p>Every square is a day. The deeper the green, the more you wrote.</p>
        </div>
      </header>

      <div className="insights-scroll">
        <div className="stat-row">
          <div className="stat hero-stat">
            <div className="stat-label">
              <IconSpark size={14} /> Current streak
            </div>
            <div className="stat-value">
              {stats.current}
              <span>{stats.current === 1 ? "day" : "days"}</span>
            </div>
          </div>
          <div className="stat">
            <div className="stat-label">Longest streak</div>
            <div className="stat-value">
              {stats.longest}
              <span>{stats.longest === 1 ? "day" : "days"}</span>
            </div>
          </div>
          <div className="stat">
            <div className="stat-label">Days written</div>
            <div className="stat-value">{stats.total}</div>
          </div>
          <div className="stat">
            <div className="stat-label">{period === "past" ? "Words this year" : `Words in ${period}`}</div>
            <div className="stat-value">{grid.words.toLocaleString()}</div>
          </div>
        </div>

        <div className="card heat-card">
          <div className="card-head">
            <span>
              {grid.days} {grid.days === 1 ? "day" : "days"} written {period === "past" ? "in the past year" : `in ${period}`}
            </span>
            <div className="period" role="tablist" aria-label="Period">
              <button role="tab" aria-selected={period === "past"} className={period === "past" ? "on" : ""} onClick={() => setPeriod("past")}>
                Past year
              </button>
              {years.map((y) => (
                <button key={y} role="tab" aria-selected={period === y} className={period === y ? "on" : ""} onClick={() => setPeriod(y)}>
                  {y}
                </button>
              ))}
            </div>
          </div>

          <div className="heat-scroll" ref={wrap}>
            <div className="heat" style={{ "--weeks": grid.weeks } as React.CSSProperties}>
              <div className="heat-months">
                {grid.months.map((m) => (
                  <span key={m.col} style={{ gridColumn: m.col + 1 }}>
                    {m.label}
                  </span>
                ))}
              </div>
              <div className="heat-days" aria-hidden="true">
                <span />
                <span>Mon</span>
                <span />
                <span>Wed</span>
                <span />
                <span>Fri</span>
                <span />
              </div>
              <div className="heat-grid" onMouseLeave={() => setTip(null)}>
                {grid.cells.map((c) => (
                  <div
                    key={c.key}
                    className={`cell l${c.lvl}${c.out ? " out" : ""}${c.future ? " future" : ""}`}
                    onMouseEnter={(e) => {
                      if (c.out || c.future || !wrap.current) return setTip(null);
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const w = wrap.current.getBoundingClientRect();
                      setTip({ key: c.key, x: r.left - w.left + wrap.current.scrollLeft + r.width / 2, y: r.top - w.top });
                    }}
                    aria-label={`${new Date(c.ts).toDateString()}: ${data.activity[c.key]?.words || 0} words`}
                  />
                ))}
              </div>
            </div>
            {tip && (
              <div className="heat-tip" style={{ left: tip.x, top: tip.y }}>
                <strong>
                  {tipData && (tipData.words > 0 || tipData.notes.length > 0)
                    ? [
                        tipData.notes.length > 0 &&
                          `${tipData.notes.length} ${tipData.notes.length === 1 ? "entry" : "entries"}`,
                        `${tipData.words.toLocaleString()} ${tipData.words === 1 ? "word" : "words"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "No writing"}
                </strong>
                <span>
                  {(() => {
                    const [y, m, d] = tip.key.split("-").map(Number);
                    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    });
                  })()}
                </span>
              </div>
            )}
          </div>

          <div className="heat-legend">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((l) => (
              <i key={l} className={`cell l${l}`} />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="insights-split">
          <div className="card">
            <div className="card-head">
              <span>Moods {period === "past" ? "this year" : `in ${period}`}</span>
            </div>
            {moodCounts.total === 0 ? (
              <p className="muted">Tag entries with a mood to see how your year felt.</p>
            ) : (
              <>
                <div className="mood-bar">
                  {MOODS.filter((m) => moodCounts.c[m.id]).map((m) => (
                    <span
                      key={m.id}
                      style={{ flex: moodCounts.c[m.id], background: m.color }}
                      title={`${m.label}: ${moodCounts.c[m.id]}`}
                    />
                  ))}
                </div>
                <ul className="mood-legend">
                  {MOODS.filter((m) => moodCounts.c[m.id]).map((m) => (
                    <li key={m.id}>
                      <span className="mood-dot" style={{ background: m.color, width: 8, height: 8 }} />
                      {m.label}
                      <b>{moodCounts.c[m.id]}</b>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="card nudge">
            {stats.wroteToday ? (
              <>
                <div className="nudge-title">You’ve written today.</div>
                <p className="muted">That’s {stats.current} {stats.current === 1 ? "day" : "days"} in a row. Nice and steady.</p>
              </>
            ) : (
              <>
                <div className="nudge-title">Nothing written yet today.</div>
                <p className="muted">
                  {stats.current > 0
                    ? `A few lines keeps your ${stats.current}-day streak going.`
                    : "A few lines is enough to start a streak."}
                </p>
              </>
            )}
            <button className="btn" onClick={onWrite}>
              <IconCompose size={15} /> Write now
            </button>
          </div>
        </div>

        <div className="card lookback">
          <div className="card-head">
            <span>Look back</span>
          </div>
          {memories.length === 0 ? (
            <p className="muted">
              Entries you wrote a week ago, a month ago, and on this day in past years will show up here.
            </p>
          ) : (
            <ul className="memories">
              {memories.map((m) => {
                const d = display(m.note);
                return (
                  <li key={m.note.id + m.label}>
                    <button className="memory" onClick={() => onOpen(m.note.id)}>
                      <span className="memory-when">{m.label}</span>
                      <span className="memory-title">
                        <MoodDot mood={m.note.mood} />
                        {d.title || "Untitled entry"}
                      </span>
                      <span className={`memory-preview${d.sealed ? " sealed" : ""}`}>{d.preview}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
