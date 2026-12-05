# Inkwell

A calm, dark journaling app for people who write. Three panes, entries that save as you type, a movable date stamp, moods, a writing-streak heatmap, hidden and end-to-end encrypted entries, and private cloud sync.

Built with Next.js (React) and Supabase.

## Features

- **Three-pane layout**: folders (nestable, drag-and-drop), date-first entry list, and a distraction-free editor with a floating toolbar.
- **Automatic timestamps**: every entry records when it was created and last edited. A small date and time stamp sits in a corner of the editor. Drag it to any corner.
- **Focus mode** (⌘/Ctrl + .): side panes slide away and only the paragraph you're writing stays lit.
- **Writing prompts** on empty entries.
- **Look back**: see what you wrote a week ago, a month ago, and on this day in past years, from a small reminder under the greeting and on the Writing streak page. Hidden entries never resurface.
- **Templates**: start an entry from a template (Daily reflection, Gratitude, Morning pages, Evening review, Weekly review, Mood check-in, Dream journal, Travel day, Monthly goals) or make your own, from scratch or with “Save as Template” on any entry. `{{date}}`, `{{weekday}}`, `{{time}}` and `{{month}}` fill in automatically. Your templates sync with your account (stored in the profile's settings, so no database change is needed).
- **Hide**: hidden entries disappear from All Notes and folders and only show under **Hidden**.
- **Lock**: locked entries are end-to-end encrypted in the browser (see [Security](#security)).
- **Moods**: one mood per entry (calm, happy, grateful, loved, tired, low, anxious, angry), shown as soft colored dots, with a mood filter on the entry list.
- **Writing streak**: a full-year heatmap (deeper green = more words), current streak, longest streak, days written, words written, and a mood breakdown. Hover a day for its details.
- **Sign in** with email and password or Google. Notes, folders, moods, settings, and writing history sync to the cloud with row-level security.
- **Local-first sync**: works offline, uploads in the background, and updates live across devices.
- **Search** across all your writing (including locked entries while they're unlocked).
- **Export** any entry to Markdown or PDF.
- **Keyboard shortcuts** (press ⌘/Ctrl + / in the app to see them all):

  | Action | Shortcut |
  | --- | --- |
  | New entry | Alt + N |
  | New from template | Alt + T |
  | Search | ⌘/Ctrl + K |
  | Lock / remove lock | ⌘/Ctrl + L |
  | Hide / unhide | ⌘/Ctrl + Shift + H |
  | Focus mode | ⌘/Ctrl + . |
  | Checklist | ⌘/Ctrl + Shift + L |

- **Responsive**: on phones, panes slide like a native navigation stack.

## Quick start (offline mode)

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase settings, Inkwell runs fully offline with demo entries, and everything is stored in your browser.

## Cloud sync and login (Supabase)

1. **Create a project** at [supabase.com](https://supabase.com).
2. **Create the tables**: open *SQL Editor*, paste the contents of [`supabase/migrations/0001_inkwell.sql`](supabase/migrations/0001_inkwell.sql), and run it. This creates the `folders`, `notes`, and `profiles` tables, turns on row-level security, and enables Realtime on them. Then do the same with [`0002_delete_account.sql`](supabase/migrations/0002_delete_account.sql), which lets people delete their own account from the app.
3. **Set your URLs**: in *Authentication → URL Configuration*, set **Site URL** to where the app runs (for example `http://localhost:3000`, or your production URL) and add the same URL under **Redirect URLs**.
4. **Email sign-in** works out of the box. You can turn "Confirm email" on or off under *Authentication → Providers → Email*.
5. **Google sign-in**:
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an *OAuth client ID* (type: Web application).
   - Add `https://<your-project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI.
   - In Supabase, open *Authentication → Providers → Google*, turn it on, and paste the client ID and secret.
6. **Configure the app**: copy `.env.example` to `.env.local` and fill in the values from *Project Settings → API*:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-or-publishable-key
   ```

   Optional:

   ```bash
   NEXT_PUBLIC_SITE_URL=https://your-domain.com      # used in share previews and the sitemap
   NEXT_PUBLIC_CONTACT_EMAIL=you@example.com         # shown on the privacy policy page
   ```

7. Run `npm run dev` again. The landing page is at `/` and the app (with sign-in) is at `/app`.

### Deploying

Deploy to Vercel (or any Next.js host), set the two environment variables there, and add the production URL to Supabase's Site URL and Redirect URLs.

## Security

**Row-level security.** Every table has a policy that only lets a signed-in user read or write rows where `user_id = auth.uid()`. Anonymous users have no access.

**End-to-end encryption for locked entries** (`lib/crypto.ts`):

- When you lock your first entry, you choose a passphrase (or PIN). A 256-bit AES-GCM key is derived from it with **PBKDF2-SHA-256** (600,000 iterations) and a random 16-byte salt, using the browser's Web Crypto API. The key is non-extractable and lives only in memory.
- Each locked entry is encrypted with **AES-GCM** and a fresh random 12-byte IV, before it's saved locally or synced.
- The server only stores ciphertext for locked entries. The database rejects any locked row that has readable `content`, `title`, or `preview`.
- The passphrase is never stored or sent. The cloud keeps only the salt, the iteration count, and a small encrypted check value used to tell whether a passphrase is right.
- **A forgotten passphrase can't be recovered.** The app warns you clearly before you set one, and the only option afterwards is to delete the locked entries and start over.
- Locked entries lock again after the tab has been in the background for 5 minutes, or straight away with **Lock now** in the sidebar.

What isn't encrypted: everything about an entry other than its text (dates, folder, mood, word count, hidden flag), unlocked entries, and folder names. These are protected by row-level security, but the server can read them.

**Signing out** removes your entries from that device.

## How sync works

Inkwell is local-first (`lib/sync.ts`). The browser keeps a full copy and the UI never waits for the network.

- On load and whenever you return to the tab, it pulls everything for your account. Changes upload about a second after you stop typing.
- Supabase Realtime pushes changes from your other devices as they happen.
- Each record carries a `rev` timestamp; the newer copy wins. Deletions sync as tombstones, so a deleted entry doesn't come back from an old device.
- Writing-streak history from different devices is merged, never overwritten.

## Pages

- `/`: landing page (features, privacy, screenshots). Signed-in visitors and sign-in links go straight to the app.
- `/app`: the journal. Installable on phones and desktops (web app manifest and service worker).
- `/privacy`: privacy policy.

## Project structure

```
app/                  Next.js app router: landing (page.tsx), /app, /privacy, metadata, manifest
components/site/      Landing page header/footer, sign-in forwarding, service worker registration
components/
  InkwellApp.tsx      App shell, auth gate, local vs. cloud mode, all actions
  Sidebar.tsx         Folders tree, streak link, Hidden/Locked, account footer
  NoteList.tsx        Date-first entry list, search, mood filter
  Editor.tsx          Rich-text editor, floating toolbar, focus mode
  CornerClock.tsx     Draggable date/time stamp
  Insights.tsx        Writing streak heatmap and stats
  Lock.tsx            Passphrase setup, unlock screen, forgotten passphrase
  Mood.tsx            Mood picker, dots, and filter
  Templates.tsx       Template gallery, template editor, quick picks on blank entries
  AuthScreen.tsx      Email/password + Google sign-in, password reset
lib/
  store.tsx           App state, local persistence, merge logic
  vault.tsx           In-memory key, encryption and decryption of locked entries
  crypto.ts           Web Crypto: PBKDF2 + AES-GCM
  sync.ts             Supabase sync engine
  export.ts           Markdown and PDF export
  templates.ts        Starter templates and {{placeholder}} filling
supabase/migrations/  Database schema and RLS policies
scripts/              Single-file offline preview build
```

## Scripts

- `npm run dev`: development server
- `npm run build` / `npm start`: production build and server
- `npm run typecheck`: TypeScript check
- `npm run preview:build`: bundle an offline, single-file preview into `preview/`
