import type { PreviewLocationMessage } from "@reintersect/effect/previewUrls";
import { PreviewPath } from "@reintersect/effect/previewUrls";
import { Array, Match, Option, Schema } from "effect";

export const PREVIEW_HISTORY_MAX_ENTRIES = 50;

export const PreviewHistory = Schema.Struct({
  previewId: Schema.String,
  requested: PreviewPath,
  entries: Schema.NonEmptyArray(PreviewPath).pipe(Schema.maxItems(PREVIEW_HISTORY_MAX_ENTRIES)),
  index: Schema.NonNegativeInt,
}).pipe(Schema.filter(({ entries, index }) => index < entries.length));
export type PreviewHistory = typeof PreviewHistory.Type;

export type PreviewVisit = Pick<PreviewLocationMessage, "path" | "navigation" | "delta">;

export interface StartHistoryOptions {
  readonly previewId: string;
  readonly requested: string;
}

export const startHistory = ({ previewId, requested }: StartHistoryOptions): PreviewHistory => ({
  previewId,
  requested,
  entries: [requested],
  index: 0,
});

export const currentPath = ({ entries, index }: PreviewHistory) =>
  entries[index] ?? Array.headNonEmpty(entries);

export const pushPath = (history: PreviewHistory, path: string): PreviewHistory => {
  if (currentPath(history) === path) return history;

  const start = Math.max(0, history.index + 2 - PREVIEW_HISTORY_MAX_ENTRIES);
  const entries = Array.append(history.entries.slice(start, history.index + 1), path);

  return { ...history, entries, index: entries.length - 1 };
};

const replacePath = (history: PreviewHistory, path: string): PreviewHistory => ({
  ...history,
  entries: Array.replace(history.entries, history.index, path),
});

const traversePath = (history: PreviewHistory, { path, delta }: PreviewVisit): PreviewHistory => {
  const { entries, index } = history;
  const steps = delta === undefined ? [-1, 1] : [delta, -1, 1];

  return Array.findFirst(steps, (step) => entries[index + step] === path).pipe(
    Option.match({
      onNone: () => replacePath(history, path),
      onSome: (step) => ({ ...history, index: index + step }),
    }),
  );
};

export const recordVisit = (history: PreviewHistory, visit: PreviewVisit) =>
  Match.value(visit.navigation).pipe(
    Match.when("push", () => pushPath(history, visit.path)),
    Match.when("traverse", () => traversePath(history, visit)),
    Match.orElse(() => replacePath(history, visit.path)),
  );

export const requestPath = (history: PreviewHistory, requested: string): PreviewHistory => ({
  ...pushPath(history, requested),
  requested,
});

export const canStep = ({ entries, index }: PreviewHistory, delta: number) =>
  index + delta >= 0 && index + delta < entries.length;

export const stepHistory = (history: PreviewHistory, delta: number): PreviewHistory =>
  canStep(history, delta) ? { ...history, index: history.index + delta } : history;
