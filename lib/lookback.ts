import type { Note } from "./types";

export interface Memory {
  label: string;
  note: Note;
}

const sameDay = (ts: number, d: Date) => {
  const x = new Date(ts);
  return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate();
};

/**
 * Entries written a week ago, a month ago, and on this date in earlier years.
 * Hidden entries are left out, so they never surface on their own.
 */
export function lookBack(notes: Note[], now = Date.now()): Memory[] {
  const today = new Date(now);
  const y = today.getFullYear();
  const m = today.getMonth();
  const d = today.getDate();
  const targets: { label: string; date: Date }[] = [{ label: "A week ago", date: new Date(y, m, d - 7) }];
  const monthAgo = new Date(y, m - 1, d);
  // Skip "a month ago" when that date doesn't exist (e.g. March 31 → February).
  if (monthAgo.getDate() === d) targets.push({ label: "A month ago", date: monthAgo });
  for (let n = 1; n <= 10; n++) {
    const past = new Date(y - n, m, d);
    if (past.getDate() === d) targets.push({ label: n === 1 ? "A year ago" : `${n} years ago`, date: past });
  }
  const out: Memory[] = [];
  for (const t of targets) {
    for (const note of notes) {
      if (!note.hidden && sameDay(note.createdAt, t.date)) out.push({ label: t.label, note });
    }
  }
  return out;
}
