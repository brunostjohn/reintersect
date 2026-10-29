import { Array } from "effect";

export const STORY_LIVE_PREVIEW_ROWS = 3;

export const STORY_LIVE_PAGE_ROWS = 10;

export const STORY_LIVE_MAX_ROWS = 50;

export type StoryLiveState = "loading" | "error" | "empty" | "ready";

export type StoryLiveToggle = "more" | "fewer" | "none";

interface StoryLiveStateOptions {
  readonly count: number;
  readonly complete: boolean;
  readonly failed: boolean;
}

interface StoryLiveToggleOptions {
  readonly pages: number;
  readonly more: boolean;
}

export const storyLiveShownRows = (pages: number) =>
  Math.min(STORY_LIVE_PREVIEW_ROWS + pages * STORY_LIVE_PAGE_ROWS, STORY_LIVE_MAX_ROWS);

export const storyLiveQueryLimit = (pages: number) => storyLiveShownRows(pages) + 1;

export const storyLivePage = <T>(rows: ReadonlyArray<T>, pages: number) => {
  const shown = storyLiveShownRows(pages);

  return { rows: Array.take(rows, shown), more: rows.length > shown };
};

export const storyLiveState = ({ count, complete, failed }: StoryLiveStateOptions) => {
  if (count > 0) return "ready" as const;
  if (failed) return "error" as const;
  if (complete) return "empty" as const;

  return "loading" as const;
};

export const storyLiveToggle = ({ pages, more }: StoryLiveToggleOptions) => {
  if (more && storyLiveShownRows(pages) < STORY_LIVE_MAX_ROWS) return "more" as const;
  if (pages > 0) return "fewer" as const;

  return "none" as const;
};
