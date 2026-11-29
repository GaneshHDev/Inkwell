import type { MoodId } from "./types";

export const MOODS: { id: MoodId; label: string; color: string }[] = [
  { id: "calm", label: "Calm", color: "#86a8c4" },
  { id: "happy", label: "Happy", color: "#d3bd78" },
  { id: "grateful", label: "Grateful", color: "#d6a088" },
  { id: "loved", label: "Loved", color: "#c793ad" },
  { id: "tired", label: "Tired", color: "#9c9486" },
  { id: "low", label: "Low", color: "#8790a8" },
  { id: "anxious", label: "Anxious", color: "#ab98c9" },
  { id: "angry", label: "Angry", color: "#c4807a" },
];

export const moodById = (id: MoodId | null | undefined) => MOODS.find((m) => m.id === id) || null;
