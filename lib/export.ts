import { moodById } from "./moods";
import type { Note } from "./types";
import { formatLongDate, formatTime } from "./utils";

/** Convert the editor's HTML (a small, known set of tags) into Markdown. */
export function htmlToMarkdown(html: string): string {
  const root = document.createElement("div");
  root.innerHTML = html;

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent || "").replace(/ /g, " ");
    if (!(node instanceof HTMLElement)) return "";
    const inner = Array.from(node.childNodes).map(inline).join("");
    if (!inner.trim()) return node.tagName === "BR" ? "\n" : inner;
    switch (node.tagName) {
      case "B":
      case "STRONG":
        return `**${inner}**`;
      case "I":
      case "EM":
        return `*${inner}*`;
      case "S":
      case "STRIKE":
      case "DEL":
        return `~~${inner}~~`;
      case "U":
        return `<u>${inner}</u>`;
      case "A":
        return `[${inner}](${node.getAttribute("href") || ""})`;
      case "BR":
        return "\n";
      default:
        return inner;
    }
  };

  const lines: string[] = [];
  let first = true;
  for (const node of Array.from(root.childNodes)) {
    if (node instanceof HTMLElement && (node.tagName === "UL" || node.tagName === "OL")) {
      const check = node.classList.contains("checklist");
      Array.from(node.children).forEach((li, i) => {
        const text = inline(li).trim();
        const marker = check
          ? `- [${(li as HTMLElement).dataset.checked === "true" ? "x" : " "}] `
          : node.tagName === "OL"
            ? `${i + 1}. `
            : "- ";
        lines.push(marker + text);
      });
      lines.push("");
      first = false;
      continue;
    }
    const text = inline(node).trim();
    if (first) {
      if (text) {
        lines.push(`# ${text}`, "");
        first = false;
      }
      continue;
    }
    if (!text) {
      if (lines[lines.length - 1] !== "") lines.push("");
      continue;
    }
    if (node instanceof HTMLElement && node.tagName === "H2") lines.push(`## ${text}`, "");
    else if (node instanceof HTMLElement && node.tagName === "BLOCKQUOTE")
      lines.push(...text.split("\n").map((l) => `> ${l}`), "");
    else lines.push(text, "");
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function noteMarkdown(note: Note, html: string) {
  const mood = moodById(note.mood);
  const stamp = `*Written ${formatLongDate(note.createdAt)} at ${formatTime(note.createdAt)}${
    mood ? ` · Feeling ${mood.label.toLowerCase()}` : ""
  }*`;
  const md = htmlToMarkdown(html);
  // Put the stamp right under the title.
  const [head, ...rest] = md.split("\n");
  return head.startsWith("# ") ? [head, "", stamp, ...rest].join("\n") : `${stamp}\n\n${md}`;
}

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "entry"
  );
}

export function downloadText(filename: string, text: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** PDF export uses the browser's print dialog ("Save as PDF") with a dedicated print stylesheet. */
export function printNote(title: string) {
  const prev = document.title;
  document.title = title || "Inkwell entry";
  document.body.classList.add("printing");
  const done = () => {
    document.title = prev;
    document.body.classList.remove("printing");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}
