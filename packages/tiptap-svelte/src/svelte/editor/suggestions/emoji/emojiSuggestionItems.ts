import type { EmojiItem } from "@tiptap/extension-emoji";
import type { CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
import { Array, Match, Option, Order, pipe } from "effect";

export type EmojiSuggestionItem =
  | { readonly kind: "standard"; readonly item: EmojiItem }
  | {
      readonly kind: "custom";
      readonly record: CustomEmojiRecord;
      readonly sourceLabel: string;
      readonly viaAlias?: string;
    };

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

export const matchCustomEmoji = (record: CustomEmojiRecord, normalizedQuery: string) =>
  record.name.includes(normalizedQuery)
    ? Option.some({ viaAlias: Option.none<string>() })
    : Option.map(
        Array.findFirst(record.aliases, (alias) => alias.includes(normalizedQuery)),
        (alias) => ({ viaAlias: Option.some(alias) }),
      );

const termMatchRank = (term: string, query: string) => {
  if (term === query) return 0;
  if (term.startsWith(query)) return 1;
  return 2;
};

const customMatchRank = (record: CustomEmojiRecord, query: string) =>
  Math.min(...Array.map([record.name, ...record.aliases], (term) => termMatchRank(term, query)));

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
        customMatchRank(record, normalizedQuery),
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
