import type { ChatVisibleRange } from "./types";
import { Array, Option } from "effect";

export const CHAT_WINDOW_TRIM = true;
const LIVE_PAGE_MARGIN = 1;
const TRIM_PAGE_MARGIN = 2;

export interface ChatVisiblePages {
  readonly first: number;
  readonly last: number;
}

export const visiblePages = (
  pages: readonly ReadonlySet<string>[],
  { firstKey, lastKey }: ChatVisibleRange,
) =>
  Option.filter(
    Option.all({
      first: Array.findFirstIndex(pages, (keys) => keys.has(firstKey)),
      last: Array.findLastIndex(pages, (keys) => keys.has(lastKey)),
    }),
    ({ first, last }) => first <= last,
  );

export const keptPages = ({ first, last }: ChatVisiblePages, count: number) => ({
  start: Math.max(0, first - TRIM_PAGE_MARGIN),
  end: Math.min(count, last + TRIM_PAGE_MARGIN + 1),
});

export const isLivePage = ({ first, last }: ChatVisiblePages, index: number) =>
  index >= first - LIVE_PAGE_MARGIN && index <= last + LIVE_PAGE_MARGIN;
