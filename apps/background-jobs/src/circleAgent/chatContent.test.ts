import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  documentNode,
  makeCustomEmojiNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { requestPromptDocument, scrubMarkdownDashes } from "./chatContent";

const HARD_BREAK: JSONContent = { type: "hardBreak" };

const MENTION = personMentionNode("member_theo", "Theo");

const CUSTOM_EMOJI = makeCustomEmojiNode({ id: "emoji_1", name: "shipit" });

const project = (content: JSONContent, text = "Where did the rollout land?") =>
  requestPromptDocument({ content: Option.some(content), text });

describe("requestPromptDocument", () => {
  it.effect("keeps text, hard breaks, mentions and emoji and drops marks", () =>
    Effect.gen(function* () {
      const document = yield* project(
        documentNode([
          paragraphNode([
            textNode("Can "),
            MENTION,
            textNode(" check the ", [{ type: "bold" }]),
            textNode("runbook", [{ type: "link", attrs: { href: "https://example.com" } }]),
            HARD_BREAK,
            textNode("before Friday "),
            CUSTOM_EMOJI,
          ]),
        ]),
      );

      expect(document).toEqual(
        documentNode([
          paragraphNode([
            textNode("Can "),
            MENTION,
            textNode(" check the "),
            textNode("runbook"),
            HARD_BREAK,
            textNode("before Friday "),
            CUSTOM_EMOJI,
          ]),
        ]),
      );
    }),
  );

  it.effect("drops images, files and reference blocks", () =>
    Effect.gen(function* () {
      const document = yield* project(
        documentNode([
          paragraphNode([textNode("Here is the screenshot.")]),
          { type: "image", attrs: { id: "asset_1" } },
          { type: "file", attrs: { id: "attachment_1" } },
          {
            type: "referenceBlock",
            attrs: { provider: "linear", url: "https://linear.app/acme/issue/ENG-1" },
          },
        ]),
      );

      expect(document).toEqual(
        documentNode([paragraphNode([textNode("Here is the screenshot.")])]),
      );
    }),
  );

  it.effect("carries quotes, tables and polls as rendered text lines", () =>
    Effect.gen(function* () {
      const cell = (type: string, text: string) => ({
        type,
        content: [paragraphNode([textNode(text)])],
      });
      const document = yield* project(
        documentNode([
          { type: "blockquote", content: [paragraphNode([textNode("Quoted material")])] },
          { type: "quote", content: [paragraphNode([textNode("Ship it Friday")])] },
          {
            type: "table",
            content: [
              { type: "tableRow", content: [cell("tableHeader", "Owner")] },
              { type: "tableRow", content: [cell("tableCell", "Theo")] },
            ],
          },
          {
            type: "poll",
            attrs: {
              id: "poll_1",
              question: "Which day?",
              options: [
                { id: "option_1", label: "Friday" },
                { id: "option_2", label: "Monday" },
              ],
              allowMultiple: false,
              closesAt: null,
              published: true,
            },
          },
        ]),
      );
      const lines = (document.content ?? []).flatMap((paragraph) =>
        (paragraph.content ?? []).map((node) => node.text ?? ""),
      );

      expect(lines).toContain("> Quoted material");
      expect(lines).toContain("Ship it Friday");
      expect(lines.some((line) => line.startsWith("<Quote"))).toBe(true);
      expect(lines).toContain("</Quote>");
      expect(lines.some((line) => line.includes("Owner"))).toBe(true);
      expect(lines.some((line) => line.includes("Theo"))).toBe(true);
      expect(lines).toContain('<Poll id="poll_1" choice="single" stale="true">');
      expect(lines).toContain("Which day?");
      expect(lines).toContain("- Friday");
      expect(lines).toContain("</Poll>");
    }),
  );

  it.effect("turns headings and code into paragraphs and keeps lists", () =>
    Effect.gen(function* () {
      const document = yield* project(
        documentNode([
          { type: "heading", attrs: { level: 2 }, content: [textNode("Rollout")] },
          { type: "codeBlock", content: [textNode("pnpm deploy\npnpm verify")] },
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [paragraphNode([textNode("EU first")])] }],
          },
        ]),
      );

      expect(document).toEqual(
        documentNode([
          paragraphNode([textNode("Rollout")]),
          paragraphNode([textNode("pnpm deploy")]),
          paragraphNode([textNode("pnpm verify")]),
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [paragraphNode([textNode("EU first")])] }],
          },
        ]),
      );
    }),
  );

  it.effect("falls back to the plain request text when nothing can be kept", () =>
    Effect.gen(function* () {
      const document = yield* project(
        documentNode([{ type: "image", attrs: { id: "asset_1" } }]),
        "What is in this photo?\nThanks",
      );
      const withoutContent = yield* requestPromptDocument({
        content: Option.none(),
        text: "What is in this photo?",
      });

      expect(document).toEqual(
        documentNode([
          paragraphNode([textNode("What is in this photo?")]),
          paragraphNode([textNode("Thanks")]),
        ]),
      );
      expect(withoutContent).toEqual(
        documentNode([paragraphNode([textNode("What is in this photo?")])]),
      );
    }),
  );
});

describe("scrubMarkdownDashes", () => {
  it("scrubs prose dashes and leaves code alone", () => {
    expect(
      scrubMarkdownDashes(
        "The deploy — which failed — is back.\n\nRun `pnpm test -- --watch` first.\n\n```sh\npnpm deploy -- --force\n```",
      ),
    ).toBe(
      "The deploy, which failed, is back.\n\nRun `pnpm test -- --watch` first.\n\n```sh\npnpm deploy -- --force\n```",
    );
  });

  it("keeps list markers and rules", () => {
    expect(scrubMarkdownDashes("- first\n- second\n\n---\n\nDone")).toBe(
      "- first\n- second\n\n---\n\nDone",
    );
  });
});
