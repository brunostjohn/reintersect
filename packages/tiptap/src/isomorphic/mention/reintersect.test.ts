import { describe, expect, it } from "vitest";
import { documentNode, paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { personMentionNode, reintersectMentionNode } from "#isomorphic/mention/attrs.ts";
import { mentionsReintersect } from "#isomorphic/mention/reintersect.ts";
import { quoteNode } from "#isomorphic/quote/attrs.ts";

const anchor = { exact: "Ship it", prefix: "", suffix: "", start: 0 };
const source = { kind: "post", id: "post-1" } as const;

describe("mentionsReintersect", () => {
  it("finds a mention in a paragraph", () => {
    const content = documentNode([
      paragraphNode([reintersectMentionNode(), textNode(" what did we decide?")]),
    ]);

    expect(mentionsReintersect(content)).toBe(true);
  });

  it("finds a mention nested inside a list", () => {
    const content = documentNode([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [paragraphNode([textNode("ask "), reintersectMentionNode()])],
          },
        ],
      },
    ]);

    expect(mentionsReintersect(content)).toBe(true);
  });

  it("ignores a mention inside quoted content", () => {
    const content = documentNode([
      quoteNode({ source, anchor, content: [paragraphNode([reintersectMentionNode()])] }),
      paragraphNode([textNode("agreed")]),
    ]);

    expect(mentionsReintersect(content)).toBe(false);
  });

  it("ignores person mentions", () => {
    const content = documentNode([
      paragraphNode([personMentionNode("member-1", "Reintersect"), textNode(" hi")]),
    ]);

    expect(mentionsReintersect(content)).toBe(false);
  });

  it("ignores a reintersect mention with a different id", () => {
    const content = documentNode([
      paragraphNode([
        {
          type: "mention",
          attrs: { itemType: "reintersect", id: "someone-else", text: "Reintersect" },
        },
      ]),
    ]);

    expect(mentionsReintersect(content)).toBe(false);
  });

  it("is false for empty content", () => {
    expect(mentionsReintersect(null)).toBe(false);
    expect(mentionsReintersect(undefined)).toBe(false);
    expect(mentionsReintersect(documentNode())).toBe(false);
  });
});
