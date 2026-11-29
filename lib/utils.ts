export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Turn editor HTML into plain text lines, keeping block boundaries. */
export function htmlToLines(html: string): string[] {
  if (typeof document === "undefined") return [html];
  const el = document.createElement("div");
  el.innerHTML = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(div|p|h1|h2|h3|li|blockquote|pre)>/gi, "\n");
  return (el.textContent || "")
    .split("\n")
    .map((l) => l.replace(/ /g, " ").trim())
    .filter(Boolean);
}

export function deriveMeta(html: string) {
  const lines = htmlToLines(html);
  const title = (lines[0] || "").slice(0, 120);
  const preview = lines.slice(1).join(" ").slice(0, 160);
  const wordCount = lines.join(" ").split(/\s+/).filter(Boolean).length;
  return { title, preview, wordCount };
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Compact time for the note list: time today, weekday this week, date otherwise. */
export function formatListTime(ts: number, now = Date.now()) {
  const d = new Date(ts);
  const n = new Date(now);
  if (sameDay(d, n)) return formatTime(ts);
  const y = new Date(now - 86400000);
  if (sameDay(d, y)) return "Yesterday";
  if (now - ts < 6 * 86400000) return d.toLocaleDateString(undefined, { weekday: "long" });
  if (d.getFullYear() === n.getFullYear())
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatLongDate(ts: number) {
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelative(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return formatListTime(ts, now);
}

/** Section label used to group the note list, Apple Notes style. */
export function groupLabel(ts: number, now = Date.now()) {
  const d = new Date(ts);
  const n = new Date(now);
  if (sameDay(d, n)) return "Today";
  if (sameDay(d, new Date(now - 86400000))) return "Yesterday";
  const days = (now - ts) / 86400000;
  if (days < 7) return "Previous 7 Days";
  if (days < 30) return "Previous 30 Days";
  if (d.getFullYear() === n.getFullYear()) return d.toLocaleDateString(undefined, { month: "long" });
  return String(d.getFullYear());
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const isMac = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function monthLabel(ts: number, now = Date.now()) {
  const d = new Date(ts);
  return d.getFullYear() === new Date(now).getFullYear()
    ? d.toLocaleDateString(undefined, { month: "long" })
    : d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 5) return "Still up?";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 22) return "Good evening";
  return "Good night";
}

const PROMPTS = [
  "What's on your mind?",
  "What made today different?",
  "What are you grateful for right now?",
  "What's been taking up space in your head?",
  "Describe one small moment from today.",
  "How are you, honestly?",
  "What would make tomorrow good?",
  "What did you notice today?",
];

/** A stable writing prompt per note, so it doesn't change while you look at it. */
export function promptFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return PROMPTS[Math.abs(h) % PROMPTS.length];
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(ts: number) {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
