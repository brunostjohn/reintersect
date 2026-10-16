import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  appMentionNode,
  decodeMentionAttrs,
  MentionIdSchema,
  makeMentionNode,
  mentionAttrsOption,
  personMentionNode,
  REINTERSECT_MENTION_ID,
  REINTERSECT_MENTION_TEXT,
  reintersectMentionNode,
} from "#isomorphic/mention/attrs.ts";

describe("mention attr schemas", () => {
  it("decodes each valid mention type", () => {
    const person = decodeMentionAttrs({ itemType: "person", id: "member-1", text: "Fabia" });
    const circle = decodeMentionAttrs({
      itemType: "circle",
      id: "circle-1",
      text: "All Hands",
      emoji: "👩‍💻",
      contextLabel: null,
    });
    const post = decodeMentionAttrs({
      itemType: "post",
      id: "post-1",
      text: "Launch brief",
      contextLabel: "Fabia Only",
    });

    expect(Either.isRight(person)).toBe(true);
    expect(Either.isRight(circle)).toBe(true);
    expect(Either.isRight(post)).toBe(true);
    if (Either.isRight(person)) {
      expect(person.right).toMatchObject({ itemType: "person", id: "member-1", text: "Fabia" });
    }
  });

  it("rejects malformed attrs without throwing", () => {
    const rows = [
      { itemType: "person", id: null, text: "Fabia" },
      { itemType: "person", id: "", text: "Fabia" },
      { id: "member-1", text: "Fabia" },
      { itemType: null, id: "member-1" },
      { itemType: "reply", id: "reply-1" },
      { itemType: "person", id: 42 },
      null,
      undefined,
      "mention",
    ];

    for (const row of rows) {
      expect(Either.isLeft(decodeMentionAttrs(row))).toBe(true);
      expect(Option.isNone(mentionAttrsOption(row))).toBe(true);
    }
  });

  it("round-trips constructor output through the decoder", () => {
    const nodes = [
      makeMentionNode({
        itemType: "person",
        id: MentionIdSchema.make("member-1"),
        text: "Fabia",
      }),
      makeMentionNode({
        itemType: "circle",
        id: MentionIdSchema.make("circle-1"),
        text: "All Hands",
        emoji: "👩‍💻",
      }),
      makeMentionNode({
        itemType: "post",
        id: MentionIdSchema.make("post-1"),
        text: "Launch brief",
        emoji: null,
        contextLabel: "Fabia Only",
      }),
    ];

    for (const node of nodes) {
      expect(node.type).toBe("mention");
      expect(Option.isSome(mentionAttrsOption(node.attrs))).toBe(true);
    }
  });

  it("carries an agent conversation mention with its circle context", () => {
    const node = makeMentionNode({
      itemType: "agentConversation",
      id: MentionIdSchema.make("conversation-1"),
      text: "Pricing rethink",
      contextLabel: "Shared with Growth",
    });

    expect(node.attrs).toEqual({
      itemType: "agentConversation",
      id: "conversation-1",
      text: "Pricing rethink",
      emoji: null,
      contextLabel: "Shared with Growth",
    });
    expect(Option.isSome(mentionAttrsOption(node.attrs))).toBe(true);
  });

  it("decodes a Reintersect mention", () => {
    const decoded = decodeMentionAttrs({
      itemType: "reintersect",
      id: REINTERSECT_MENTION_ID,
      text: REINTERSECT_MENTION_TEXT,
    });

    expect(Either.isRight(decoded)).toBe(true);
    if (Either.isRight(decoded)) {
      expect(decoded.right).toEqual({
        itemType: "reintersect",
        id: "reintersect",
        text: "Reintersect",
        emoji: null,
        contextLabel: null,
      });
    }
  });

  it("rejects a Reintersect mention with any other id", () => {
    const rows = [
      { itemType: "reintersect", id: "member-1", text: "Reintersect" },
      { itemType: "reintersect", id: "Reintersect", text: "Reintersect" },
      { itemType: "reintersect", id: "", text: "Reintersect" },
      { itemType: "reintersect", text: "Reintersect" },
    ];

    for (const row of rows) {
      expect(Either.isLeft(decodeMentionAttrs(row))).toBe(true);
    }
  });

  it("builds the Reintersect mention node", () => {
    const node = reintersectMentionNode();

    expect(node).toEqual({
      type: "mention",
      attrs: {
        itemType: "reintersect",
        id: "reintersect",
        text: "Reintersect",
        emoji: null,
        contextLabel: null,
      },
    });
    expect(Option.isSome(mentionAttrsOption(node.attrs))).toBe(true);
  });

  it("nulls the attrs a mention variant does not carry", () => {
    expect(personMentionNode("member-1", "Fabia")).toEqual(
      makeMentionNode({ itemType: "person", id: MentionIdSchema.make("member-1"), text: "Fabia" }),
    );
    expect(personMentionNode("member-1", "Fabia").attrs).toEqual({
      itemType: "person",
      id: "member-1",
      text: "Fabia",
      emoji: null,
      contextLabel: null,
    });
  });
});

describe("app mentions", () => {
  it("decodes an app install mention and builds the node the composer inserts", () => {
    const node = appMentionNode("install_1", "Acme Deploys");

    expect(node).toEqual({
      type: "mention",
      attrs: {
        itemType: "app",
        id: "install_1",
        text: "Acme Deploys",
        emoji: null,
        contextLabel: null,
      },
    });
    expect(Option.isSome(mentionAttrsOption(node.attrs))).toBe(true);
  });
});
