import type { Template } from "./types";

/** Placeholders that fill in when a template is used. */
export const PLACEHOLDERS: { token: string; label: string }[] = [
  { token: "{{date}}", label: "date" },
  { token: "{{weekday}}", label: "weekday" },
  { token: "{{time}}", label: "time" },
  { token: "{{month}}", label: "month" },
];

export function expandTemplate(html: string, now = new Date()) {
  const date = now.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const weekday = now.toLocaleDateString(undefined, { weekday: "long" });
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const month = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return html
    .replace(/\{\{\s*date\s*\}\}/gi, date)
    .replace(/\{\{\s*weekday\s*\}\}/gi, weekday)
    .replace(/\{\{\s*time\s*\}\}/gi, time)
    .replace(/\{\{\s*month\s*\}\}/gi, month);
}

const E = "<div><br></div>";

/** Starter templates. Built in, so they never need syncing and can be updated with the app. */
export const BUILTIN_TEMPLATES: Template[] = [
  {
    id: "builtin:daily",
    name: "Daily reflection",
    content: `<div>{{weekday}}, {{date}}</div><h2>How am I feeling?</h2>${E}<h2>What happened today?</h2>${E}<h2>One thing I learned</h2>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:gratitude",
    name: "Gratitude",
    content: `<div>Grateful for · {{date}}</div><div>Three things I’m grateful for today:</div><ol><li><br></li><li><br></li><li><br></li></ol><h2>Why they mattered</h2>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:morning",
    name: "Morning pages",
    content: `<div>Morning pages · {{date}}</div><blockquote>Write without stopping. Don’t edit, don’t judge. Just keep the pen moving.</blockquote>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:evening",
    name: "Evening review",
    content: `<div>Evening · {{date}}</div><h2>Today’s wins</h2><ul><li><br></li></ul><h2>What drained me</h2>${E}<h2>Tomorrow I will</h2><ul class="checklist"><li><br></li></ul>`,
    createdAt: 0,
  },
  {
    id: "builtin:weekly",
    name: "Weekly review",
    content: `<div>Week of {{date}}</div><h2>Highlights</h2><ul><li><br></li></ul><h2>What was hard</h2>${E}<h2>What I’m letting go of</h2>${E}<h2>Next week’s focus</h2><ul class="checklist"><li><br></li></ul>`,
    createdAt: 0,
  },
  {
    id: "builtin:checkin",
    name: "Mood check-in",
    content: `<div>Check-in · {{time}}</div><h2>Right now I feel</h2>${E}<h2>What’s behind it</h2>${E}<h2>What would help</h2>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:dream",
    name: "Dream journal",
    content: `<div>Dream · {{date}}</div><h2>The dream</h2>${E}<h2>How it felt</h2>${E}<h2>What it might mean</h2>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:travel",
    name: "Travel day",
    content: `<div>Travel · {{date}}</div><h2>Where I am</h2>${E}<h2>What I saw</h2>${E}<h2>What I ate</h2>${E}<h2>Best moment</h2>${E}`,
    createdAt: 0,
  },
  {
    id: "builtin:goals",
    name: "Monthly goals",
    content: `<div>Goals for {{month}}</div><h2>This month I want to</h2><ul class="checklist"><li><br></li><li><br></li><li><br></li></ul><h2>Why it matters</h2>${E}`,
    createdAt: 0,
  },
];

export const isBuiltin = (id: string) => id.startsWith("builtin:");
