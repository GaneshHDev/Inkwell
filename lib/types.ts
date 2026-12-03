export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type MoodId = "calm" | "happy" | "grateful" | "loved" | "tired" | "low" | "anxious" | "angry";

/** AES-GCM ciphertext. Both fields are base64. */
export interface Cipher {
  v: 1;
  iv: string;
  data: string;
}

/** Everything needed to re-derive the encryption key from a passphrase. Never holds the key itself. */
export interface Vault {
  salt: string;
  iterations: number;
  /** A known string encrypted with the key, used to check a passphrase before decrypting notes. */
  check: Cipher;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  /** Last local modification, used for sync conflict resolution. */
  rev: number;
}

export interface Note {
  id: string;
  folderId: string | null;
  /** Rich text HTML. Always "" for locked notes (the text lives in `cipher`). */
  content: string;
  /** Derived from the first line. "" for locked notes. */
  title: string;
  /** Derived from the lines after the title. "" for locked notes. */
  preview: string;
  wordCount: number;
  createdAt: number;
  /** Last time the text was edited. */
  updatedAt: number;
  /** Last modification of any kind (text, folder, mood, flags); drives sync. */
  rev: number;
  hidden: boolean;
  locked: boolean;
  cipher: Cipher | null;
  mood: MoodId | null;
}

/** A reusable starting point for an entry. `content` is editor HTML and may contain {{placeholders}}. */
export interface Template {
  id: string;
  name: string;
  content: string;
  createdAt: number;
}

export interface Settings {
  widgetCorner: Corner;
  sidebarCollapsed: boolean;
}

/** Words written and entries touched on one local calendar day (key: YYYY-MM-DD). */
export interface DayActivity {
  words: number;
  notes: string[];
}

export interface AppData {
  version: 2;
  folders: Folder[];
  notes: Note[];
  settings: Settings;
  vault: Vault | null;
  activity: Record<string, DayActivity>;
  /** Your own templates (the starter ones are built in and not stored). */
  templates: Template[];
  /** rev of the settings/vault/activity/templates bundle, synced as one row. */
  profileRev: number;
  /** Deleted note/folder ids and when they were deleted, so deletions sync. */
  tombstones: Record<string, number>;
}

export type View =
  | { type: "all" }
  | { type: "folder"; id: string }
  | { type: "hidden" }
  | { type: "locked" }
  | { type: "streak" };
