import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { contentFacts, referenceKey } from "#circleChat/load/content";

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...content] }],
});

describe("referenceKey", () => {
  it("turns a specific pull request or issue into an anchor key", () => {
    expect(
      referenceKey({
        provider: "github",
        identifier: "reintersect/reintersect#2118",
        url: "https://github.com/reintersect/reintersect/pull/2118",
      }),
    ).toBe("github:pr:2118");
    expect(
      referenceKey({
        provider: "Github",
        identifier: "reintersect/reintersect#40",
        url: "https://github.com/reintersect/reintersect/issues/40",
      }),
    ).toBe("github:issue:40");
  });

  it("keys Linear issues, Reintersect conversations and web pages", () => {
    expect(referenceKey({ provider: "linear", identifier: "REI-441", url: "" })).toBe(
      "linear:REI-441",
    );
    expect(referenceKey({ provider: "Reintersect", identifier: "post:post_1", url: "" })).toBe(
      "reintersect:post:post_1",
    );
    expect(
      referenceKey({
        provider: "web",
        identifier: "https://example.com/runbooks/pg17",
        url: "https://example.com/runbooks/pg17",
      }),
    ).toMatch(/^url:https:\/\/example\.com\/runbooks\/pg17/);
  });
});

describe("contentFacts", () => {
  it("renders mentions, keeps member ids and appends reference keys to the text", () => {
    const facts = contentFacts(
      paragraph(
        { type: "mention", attrs: { id: "member-kai", text: "Kai", itemType: "person" } },
        { type: "text", text: " can you review " },
        {
          type: "externalReference",
          attrs: {
            provider: "github",
            identifier: "reintersect/reintersect#2118",
            url: "https://github.com/reintersect/reintersect/pull/2118",
            title: null,
          },
        },
      ),
    );

    expect(facts.mentions).toEqual(["member-kai"]);
    expect(facts.references).toEqual(["github:pr:2118"]);
    expect(facts.text).toBe("@Kai can you review [ref:github:pr:2118]");
  });

  it("leaves a plain message alone", () => {
    expect(contentFacts(paragraph({ type: "text", text: "morning all" }))).toEqual({
      text: "morning all",
      mentions: [],
      references: [],
    });
  });
});
