import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import { getContext, setContext } from "svelte";

export interface MentionPinnedItem extends MentionSuggestionItem {
  readonly keywords: readonly string[];
}

export interface MentionPinnedItems {
  readonly items: readonly MentionPinnedItem[];
  onInserted?: (item: MentionPinnedItem, method: "picked" | "typed") => void;
}

const MENTION_PINNED_ITEMS_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/mention-pinned-items",
);

export const setMentionPinnedItems = (pinned: MentionPinnedItems): void => {
  setContext(MENTION_PINNED_ITEMS_KEY, pinned);
};

export const getMentionPinnedItems = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(MENTION_PINNED_ITEMS_KEY) as MentionPinnedItems | undefined;

export const useOptionalMentionPinnedItems = (): MentionPinnedItems | undefined =>
  getContext<MentionPinnedItems | undefined>(MENTION_PINNED_ITEMS_KEY);

export const matchPinnedItems = (items: readonly MentionPinnedItem[], query: string) => {
  const needle = query.trim().toLocaleLowerCase();

  return items.filter((item) =>
    [item.text, ...item.keywords].some((candidate) =>
      candidate.toLocaleLowerCase().startsWith(needle),
    ),
  );
};
