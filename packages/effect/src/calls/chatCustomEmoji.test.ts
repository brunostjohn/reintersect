import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap } from "effect";
import {
  chatBodyCustomEmojiIds,
  chatMessageCustomEmojiIds,
  legendForMessage,
  toCallChatCustomEmoji,
} from "#calls/chatCustomEmoji";
import { CALL_CHAT_BODY_CUSTOM_EMOJI_LIMIT } from "#calls/constants";

const body = JSON.stringify({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Ship it " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
        { type: "mention", attrs: { id: "member-1", text: "Ada" } },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [{ type: "customEmoji", attrs: { id: "emoji-2", name: "parrot" } }],
        },
      ],
    },
  ],
});

const entry = (id: string) =>
  toCallChatCustomEmoji({
    id,
    name: id,
    image: `emoji/${id}.png`,
    imageTransformedAt: new Date(1000),
    imageAnimated: null,
    deletedAt: null,
  });

describe("chatBodyCustomEmojiIds", () => {
  it("collects custom emoji ids from nested nodes only", () => {
    expect(chatBodyCustomEmojiIds(body)).toStrictEqual(["emoji-1", "emoji-2"]);
  });

  it("returns nothing for a body that is not JSON", () => {
    expect(chatBodyCustomEmojiIds("hello")).toStrictEqual([]);
  });

  it("reads at most the first thirty-two distinct ids of a body", () => {
    const crowded = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: Array.map(Array.range(1, 40), (index) => ({
            type: "customEmoji",
            attrs: { id: `emoji-${index % 36}` },
          })),
        },
      ],
    });

    const ids = chatBodyCustomEmojiIds(crowded);

    expect(CALL_CHAT_BODY_CUSTOM_EMOJI_LIMIT).toBe(32);
    expect(ids).toHaveLength(32);
    expect(new Set(ids).size).toBe(32);
    expect(ids[0]).toBe("emoji-1");
  });
});

describe("chatMessageCustomEmojiIds", () => {
  it("adds custom reaction keys once and skips Unicode reactions", () => {
    expect(
      chatMessageCustomEmojiIds({
        body,
        reactions: [{ emoji: "👍" }, { emoji: "custom:emoji-3" }, { emoji: "custom:emoji-1" }],
      }),
    ).toStrictEqual(["emoji-1", "emoji-2", "emoji-3"]);
  });
});

describe("legendForMessage", () => {
  it("keeps the resolved entries in order and drops ids that did not resolve", () => {
    const legend = HashMap.fromIterable([
      ["emoji-1", entry("emoji-1")],
      ["emoji-3", entry("emoji-3")],
    ]);

    expect(
      legendForMessage(legend, { body, reactions: [{ emoji: "custom:emoji-3" }] }),
    ).toStrictEqual([entry("emoji-1"), entry("emoji-3")]);
  });

  it("carries the transform time as epoch milliseconds and a boolean animation flag", () => {
    expect(entry("emoji-1")).toStrictEqual({
      id: "emoji-1",
      name: "emoji-1",
      image: "emoji/emoji-1.png",
      imageTransformedAt: 1000,
      animated: false,
      deleted: false,
    });
  });

  it("marks an emoji the workspace removed", () => {
    expect(
      toCallChatCustomEmoji({
        id: "emoji-gone",
        name: "gone",
        image: "emoji/gone.png",
        imageTransformedAt: null,
        imageAnimated: false,
        deletedAt: new Date(0),
      }).deleted,
    ).toBe(true);
  });
});
