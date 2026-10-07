import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textDocument,
  textNode,
} from "#isomorphic/index.ts";
import { DISCORD_BODY_MAX_CHARS, DISCORD_MAX_CONTENT_CHARS, tiptapToDiscord } from "./index.ts";

const VIEW_URL = "https://app.reintersect.com/c/design/p/launch";
const LOSSY_TAIL = `\n\n…\n-# Some of this only renders in Reintersect · [View in full](<${VIEW_URL}>)`;
const ADA = "123456789012345678";
const BO = "223456789012345678";

const WORDS = "lorem ipsum dolor sit amet consectetur adipiscing elit";

const render = (content: JSONContent, title?: JSONContent) =>
  tiptapToDiscord({ type: "posts", content, title, viewUrl: VIEW_URL });

const bodyOf = (content: string) => {
  expect(content.endsWith(LOSSY_TAIL)).toBe(true);

  return content.slice(0, -LOSSY_TAIL.length);
};

const paragraphs = Array.from({ length: 40 }, (_, index) => `Paragraph ${index}: ${WORDS}`);

describe("tiptapToDiscord truncation", () => {
  it("cuts between paragraphs and keeps the footer under the message limit", () => {
    const result = render(textDocument(paragraphs));
    const body = bodyOf(result.content);
    const kept = body.split("\n\n");
    const next = paragraphs[kept.length] ?? "";

    expect(result.truncated).toBe(true);
    expect(result.lossy).toBe(true);
    expect(result.content.length).toBeLessThanOrEqual(DISCORD_MAX_CONTENT_CHARS);
    expect(body.length).toBeLessThanOrEqual(DISCORD_BODY_MAX_CHARS);
    expect(kept).toEqual(paragraphs.slice(0, kept.length));
    expect(body.length + 2 + next.length).toBeGreaterThan(DISCORD_BODY_MAX_CHARS);
  });

  it("cuts between list items", () => {
    const items = Array.from({ length: 120 }, (_, index) => `item ${index} ${WORDS}`);
    const result = render(
      documentNode([
        {
          type: "bulletList",
          content: items.map((item) => ({
            type: "listItem",
            content: [paragraphNode([textNode(item)])],
          })),
        },
      ]),
    );
    const lines = bodyOf(result.content).split("\n");

    expect(lines.length).toBeLessThan(items.length);
    expect(lines).toEqual(items.slice(0, lines.length).map((item) => `- ${item}`));
  });

  it("clips one oversized paragraph at a word and closes its marks", () => {
    const text = Array.from({ length: 300 }, () => WORDS).join(" ");
    const result = render(documentNode([paragraphNode([textNode(text, [{ type: "bold" }])])]));
    const body = bodyOf(result.content);
    const inner = body.slice(2, -2);

    expect(body.startsWith("**lorem")).toBe(true);
    expect(body.endsWith("**")).toBe(true);
    expect(body.length).toBeLessThanOrEqual(DISCORD_BODY_MAX_CHARS);
    expect(text.startsWith(inner)).toBe(true);
    expect(text[inner.length]).toBe(" ");
  });

  it("keeps the title and clips the first block when it alone is too long", () => {
    const text = Array.from({ length: 300 }, () => WORDS).join(" ");
    const body = bodyOf(
      render(textDocument(text), documentNode([paragraphNode([textNode("Launch plan")])])).content,
    );

    expect(body.startsWith("**Launch plan**\n\nlorem ipsum")).toBe(true);
    expect(body.length).toBeLessThanOrEqual(DISCORD_BODY_MAX_CHARS);
    expect(text[body.length - "**Launch plan**\n\n".length]).toBe(" ");
  });

  it("clips one oversized code block at a line and closes the fence", () => {
    const lines = Array.from({ length: 500 }, (_, index) => `line ${index}`);
    const body = bodyOf(
      render(
        documentNode([
          { type: "codeBlock", attrs: { language: "ts" }, content: [textNode(lines.join("\n"))] },
        ]),
      ).content,
    );
    const kept = body.split("\n");

    expect(kept[0]).toBe("```ts");
    expect(kept.at(-1)).toBe("```");
    expect(kept.slice(1, -1)).toEqual(lines.slice(0, kept.length - 2));
    expect(body.length).toBeLessThanOrEqual(DISCORD_BODY_MAX_CHARS);
  });

  it("stays within the message limit when the view link is long", () => {
    const viewUrl = `https://app.reintersect.com/c/design/p/${"x".repeat(400)}`;
    const result = tiptapToDiscord({ type: "posts", content: textDocument(paragraphs), viewUrl });

    expect(result.truncated).toBe(true);
    expect(result.content.length).toBeLessThanOrEqual(DISCORD_MAX_CONTENT_CHARS);
  });

  it("only allows pings that survive the cut", () => {
    const result = tiptapToDiscord({
      type: "posts",
      viewUrl: VIEW_URL,
      discordUserId: (mention) => Option.some(mention.id === "member_ada" ? ADA : BO),
      content: documentNode([
        paragraphNode([textNode("For "), personMentionNode("member_ada", "Ada")]),
        ...paragraphs.map((paragraph) => paragraphNode([textNode(paragraph)])),
        paragraphNode([textNode("And "), personMentionNode("member_bo", "Bo")]),
      ]),
    });

    expect(result.truncated).toBe(true);
    expect(result.content).toContain(`<@${ADA}>`);
    expect(result.content).not.toContain(`<@${BO}>`);
    expect(result.allowedMentionUserIds).toEqual([ADA]);
  });
});
