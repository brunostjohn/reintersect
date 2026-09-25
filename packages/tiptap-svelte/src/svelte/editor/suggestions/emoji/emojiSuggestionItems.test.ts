import type { EmojiItem } from "@tiptap/extension-emoji";
import type { CustomEmojiRecord } from "#svelte/nodes/customEmoji/adapter.ts";
import { describe, expect, it } from "vitest";
import {
  type CustomEmojiSuggestionItem,
  mergeSuggestionItems,
  suggestionItemKey,
} from "./emojiSuggestionItems";

const standardEmoji = (name: string): EmojiItem => ({
  name,
  emoji: "🙂",
  shortcodes: [name],
  tags: [],
});

const customEmoji = (name: string): CustomEmojiSuggestionItem => {
  const record: CustomEmojiRecord = {
    id: `emoji-${name}`,
    name,
    teamId: null,
    src: undefined,
    srcset: undefined,
    animated: false,
    colourMap: null,
    meaning: null,
    caption: null,
    addedByMemberId: null,
    createdAt: 0,
    deletedAt: null,
  };

  return { kind: "custom", record, sourceLabel: "Acme" };
};

const keys = (items: ReturnType<typeof mergeSuggestionItems>) => items.map(suggestionItemKey);

describe("mergeSuggestionItems", () => {
  it("orders custom emoji by exact, prefix, then other matches ahead of standard emoji", () => {
    const items = mergeSuggestionItems({
      standard: [standardEmoji("ship"), standardEmoji("shipit_face")],
      custom: [customEmoji("reshipit"), customEmoji("shipit_now"), customEmoji("shipit")],
      query: "shipit",
      limit: 10,
    });

    expect(keys(items)).toEqual([
      "custom:emoji-shipit",
      "custom:emoji-shipit_now",
      "custom:emoji-reshipit",
      "ship",
      "shipit_face",
    ]);
  });

  it("normalises the query before ranking", () => {
    const items = mergeSuggestionItems({
      standard: [],
      custom: [customEmoji("shipit_now"), customEmoji("shipit")],
      query: " ShipIt ",
      limit: 10,
    });

    expect(keys(items)).toEqual(["custom:emoji-shipit", "custom:emoji-shipit_now"]);
  });

  it("caps the merged list at the limit", () => {
    const items = mergeSuggestionItems({
      standard: [standardEmoji("ship"), standardEmoji("sheep")],
      custom: [customEmoji("shipit")],
      query: "sh",
      limit: 2,
    });

    expect(keys(items)).toEqual(["custom:emoji-shipit", "ship"]);
  });

  it("returns standard emoji alone when no custom emoji match", () => {
    const items = mergeSuggestionItems({
      standard: [standardEmoji("tada")],
      custom: [],
      query: "ta",
      limit: 10,
    });

    expect(items).toEqual([{ kind: "standard", item: standardEmoji("tada") }]);
  });
});
