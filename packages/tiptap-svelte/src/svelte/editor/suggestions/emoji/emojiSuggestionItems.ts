import type { EmojiItem } from "@tiptap/extension-emoji";
import type { CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
import { Array, Match, Order, pipe } from "effect";

export type EmojiSuggestionItem =
  | { readonly kind: "standard"; readonly item: EmojiItem }
  | { readonly kind: "custom"; readonly record: CustomEmojiRecord; readonly sourceLabel: string };

export type CustomEmojiSuggestionItem = Extract<EmojiSuggestionItem, { kind: "custom" }>;

export type StandardEmojiSuggestionItem = Extract<EmojiSuggestionItem, { kind: "standard" }>;

export interface MergeSuggestionItemsOptions {
  readonly standard: ReadonlyArray<EmojiItem>;
  readonly custom: ReadonlyArray<CustomEmojiSuggestionItem>;
  readonly query: string;
  readonly limit: number;
}

export const suggestionItemKey = (item: EmojiSuggestionItem) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      standard: ({ item: emoji }) => emoji.shortcodes[0] ?? emoji.name,
      custom: ({ record }) => `custom:${record.id}`,
    }),
  );

const customMatchRank = (name: string, query: string) => {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  return 2;
};

export const mergeSuggestionItems = ({
  standard,
  custom,
  query,
  limit,
}: MergeSuggestionItemsOptions) => {
  const normalizedQuery = query.trim().toLowerCase();
  const rankedCustom = pipe(
    custom,
    Array.sortBy(
      Order.mapInput(Order.number, ({ record }: CustomEmojiSuggestionItem) =>
        customMatchRank(record.name, normalizedQuery),
      ),
      Order.mapInput(Order.string, ({ record }: CustomEmojiSuggestionItem) => record.name),
    ),
  );
  const standardItems = Array.map(
    standard,
    (item): EmojiSuggestionItem => ({ kind: "standard", item }),
  );

  const merged: ReadonlyArray<EmojiSuggestionItem> = Array.appendAll(rankedCustom, standardItems);

  return Array.take(merged, limit);
};
