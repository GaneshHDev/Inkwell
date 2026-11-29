export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export interface Note {
  id: string;
  folderId: string | null;
  /** Rich text HTML produced by the editor. */
  content: string;
  /** Derived from the first line of content. */
  title: string;
  /** Derived from the lines after the title. */
  preview: string;
  wordCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  widgetCorner: Corner;
  sidebarCollapsed: boolean;
}

export interface AppData {
  version: 1;
  folders: Folder[];
  notes: Note[];
  settings: Settings;
}

export type View = { type: "all" } | { type: "folder"; id: string };
