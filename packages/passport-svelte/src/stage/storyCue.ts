import type { StoryCue } from "./types";

export const STORY_CUES = {
  cover: { mode: "cover" },
  explore: { mode: "explore" },
} as const satisfies Record<string, StoryCue>;

export const cueEntered = (previous: StoryCue | null, cue: StoryCue) => {
  if (previous === null || previous.mode !== cue.mode) return true;
  if (previous.mode !== "story" || cue.mode !== "story") return false;

  return previous.index !== cue.index || cue.elapsedMs < previous.elapsedMs;
};

export const lookKindOf = (cue: StoryCue) => (cue.mode === "story" ? cue.segment.kind : cue.mode);

export const overlayOf = (cue: StoryCue) => {
  if (cue.mode !== "story" || cue.segment.kind === "time_lapse") return null;

  return cue.segment.kind;
};
