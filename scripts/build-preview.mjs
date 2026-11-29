// Bundles the app into one self-contained HTML file for quick sharing/previewing
// (no server needed; data lives in the browser's localStorage).
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const entry = `
import { createRoot } from "react-dom/client";
import InkwellApp from "@/components/InkwellApp";
createRoot(document.getElementById("root")).render(<InkwellApp />);
`;
const out = await build({
  stdin: { contents: entry, resolveDir: root, loader: "tsx" },
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  alias: { "@": root },
  define: {
    "process.env.NODE_ENV": '"production"',
    // The preview always runs offline, with demo data.
    "process.env.NEXT_PUBLIC_SUPABASE_URL": '""',
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": '""',
  },
  target: "es2020",
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync(path.join(root, "app/globals.css"), "utf8");
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#121413">
<title>Inkwell</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400&display=swap">
<style>${css}</style></head>
<body><div id="root"></div><script>${js}</script></body></html>`;
mkdirSync(path.join(root, "preview"), { recursive: true });
writeFileSync(path.join(root, "preview/index.html"), html);
// Fragment variant for hosts that supply their own document skeleton.
const fonts = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400&display=swap">`;
const fragment = `<title>Inkwell</title>
${fonts}
<style>${css}
.app { height: 100%; }</style>
<div id="root" style="height:100%"></div>
<script>${js}</script>`;
writeFileSync(path.join(root, "preview/inkwell-preview.html"), fragment);
console.log("preview/index.html", (html.length / 1024).toFixed(0) + " KB");
