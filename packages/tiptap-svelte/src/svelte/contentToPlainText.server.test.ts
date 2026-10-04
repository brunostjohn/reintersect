import { describe, expect, it } from "vitest";
import { contentToPlainText } from "./contentToPlainText";
import { NODE_PLAIN_TEXT_CASES, PLAIN_TEXT_FIXTURES } from "./contentToPlainTextFixtures";

describe("contentToPlainText on the server", () => {
  it("runs without a DOM", () => {
    expect(typeof globalThis.window).toBe("undefined");
  });

  it.each(PLAIN_TEXT_FIXTURES)("renders %s content to plain text", (type, content) => {
    expect(contentToPlainText(content, type)).not.toBe("");
  });

  it.each(NODE_PLAIN_TEXT_CASES)("renders %s as its text", (_, type, content, expected) => {
    expect(contentToPlainText(content, type)).toBe(expected);
  });

  it("keeps entities, mentions, emoji and block boundaries", () => {
    expect(
      contentToPlainText(
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "A & B <tag> " },
                {
                  type: "mention",
                  attrs: { id: "member-1", text: "Fabia", itemType: "person" },
                },
                { type: "text", text: " " },
                { type: "emoji", attrs: { name: "tada" } },
              ],
            },
            { type: "paragraph", content: [{ type: "text", text: "Next" }] },
          ],
        },
        "posts",
      ),
    ).toBe("A & B <tag> @Fabia 🎉 Next");
  });
});
