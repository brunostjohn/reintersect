import { describe, expect, it } from "@effect/vitest";
import { scopeDirectMessageMentions } from "#mutations/message.mentions";

const PAIR = ["member-me", "member-partner"];

const mention = (id: string, itemType = "person", text: string | null = "Kai") => ({
  type: "mention",
  attrs: { id, itemType, text },
});

const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hey " }, ...content] }],
});

describe("scopeDirectMessageMentions", () => {
  it.each([
    ["the partner", mention("member-partner")],
    ["the sender", mention("member-me")],
    ["Reintersect", mention("reintersect", "reintersect", "Reintersect")],
    ["a conversation", mention("post-1", "post", "Launch plan")],
  ])("keeps a mention of %s", (_label, node) => {
    const content = paragraph(node);

    expect(scopeDirectMessageMentions(content, PAIR)).toEqual(content);
  });

  it("turns a mention of someone outside the pair into plain text", () => {
    expect(scopeDirectMessageMentions(paragraph(mention("member-other")), PAIR)).toEqual(
      paragraph({ type: "text", text: "@Kai" }),
    );
  });

  it("drops an unlabelled mention of someone outside the pair", () => {
    expect(
      scopeDirectMessageMentions(paragraph(mention("member-other", "person", null)), PAIR),
    ).toEqual(paragraph());
  });

  it("leaves quoted content untouched", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "quote",
          attrs: {},
          content: [{ type: "paragraph", content: [mention("member-other")] }],
        },
      ],
    };

    expect(scopeDirectMessageMentions(content, PAIR)).toEqual(content);
  });
});
