import type { ReintersectDocument } from "@reintersect/api";
import { describe, expect, it } from "@effect/vitest";
import { STREAM_UNSUPPORTED_NODE_TYPES } from "@reintersect/api";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { MAX_MARKDOWN_CHARS } from "@reintersect/tiptap/server";
import { Effect, Exit } from "effect";
import { prepareStreamDocument } from "./document";
import { AppStreamInvalidPayloadError } from "./errors";
import { AppStreamEventBody } from "./types";

const paragraph = (...content: ReadonlyArray<ReintersectDocument>) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...content] }],
});

const withBlock = (block: ReintersectDocument) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }, block],
});

const prepareDocument = (document: ReintersectDocument) =>
  Effect.exit(
    prepareStreamDocument({ body: AppStreamEventBody.Document({ document }), type: "comments" }),
  );

const prepareMarkdown = (markdown: string, type: "posts" | "comments") =>
  prepareStreamDocument({ body: AppStreamEventBody.Markdown({ markdown }), type });

const plainDocument = (...paragraphs: ReadonlyArray<ReadonlyArray<string>>) => ({
  type: "doc",
  content: paragraphs.map((lines) => ({
    type: "paragraph",
    content: lines.flatMap((line, index) => [
      ...(index === 0 ? [] : [{ type: "hardBreak" }]),
      { type: "text", text: line },
    ]),
  })),
});

const PATHOLOGICAL_MARKDOWN = [
  { label: "emphasis run", markdown: "*a ".repeat(6500) },
  { label: "blockquote nesting", markdown: ">".repeat(39_000) },
  { label: "list and quote nesting", markdown: "- > ".repeat(9000) },
];

const INTEGRATION_BLOCK_NODE = {
  type: "integrationBlock",
  attrs: {
    blockId: "block_1",
    appId: "app_1",
    blockType: "deploy",
    title: "Deploy web",
    summary: "Ships main to production.",
  },
};

const invalid = (reason: AppStreamInvalidPayloadError["reason"]) =>
  Exit.fail(new AppStreamInvalidPayloadError({ reason }));

describe("prepareStreamDocument", () => {
  it.effect.each(["posts", "comments"] as const)("converts markdown for %s", (type) =>
    Effect.gen(function* () {
      const document = yield* prepareStreamDocument({
        body: AppStreamEventBody.Markdown({ markdown: "## Deployed\n\n**api** is live" }),
        type,
      });

      expect(document).toEqual({
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Deployed" }] },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "api", marks: [{ type: "bold" }] },
              { type: "text", text: " is live" },
            ],
          },
        ],
      });
    }),
  );

  it.effect.each(
    PATHOLOGICAL_MARKDOWN.flatMap((input) =>
      (["posts", "comments"] as const).map((type) => ({ ...input, type })),
    ),
  )("falls back to plain text for a $label in $type", ({ markdown, type }) =>
    Effect.gen(function* () {
      const document = yield* prepareMarkdown(markdown, type);

      expect(document).toEqual(plainDocument([markdown.trimEnd()]));
      expect(yield* validateTiptapDocument({ type, document })).toEqual(document);
    }),
  );

  it.effect("keeps paragraphs and line breaks in the plain-text fallback", () =>
    Effect.gen(function* () {
      const emphasis = "*a ".repeat(6500).trimEnd();
      const document = yield* prepareMarkdown(
        `${emphasis}\n\n\nsecond line  \r\nthird line\n  \n>`,
        "comments",
      );

      expect(document).toEqual(plainDocument([emphasis], ["second line", "third line"], [">"]));
    }),
  );

  it.effect("cuts markdown longer than the limit and ends it with an ellipsis", () =>
    Effect.gen(function* () {
      const markdown = "word ".repeat(9000);
      const document = yield* prepareMarkdown(markdown, "posts");
      const cut = `${markdown.slice(0, MAX_MARKDOWN_CHARS - 1)}…`;

      expect(cut).toHaveLength(MAX_MARKDOWN_CHARS);
      expect(document).toEqual(plainDocument([cut]));
    }),
  );

  it.effect("keeps markdown at the limit uncut", () =>
    Effect.gen(function* () {
      const markdown = `**${"a".repeat(MAX_MARKDOWN_CHARS - 4)}**`;
      const document = yield* prepareMarkdown(markdown, "posts");

      expect(document).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "a".repeat(MAX_MARKDOWN_CHARS - 4),
                marks: [{ type: "bold" }],
              },
            ],
          },
        ],
      });
    }),
  );

  it.effect("rejects empty markdown", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        prepareStreamDocument({
          body: AppStreamEventBody.Markdown({ markdown: "  \n\n " }),
          type: "posts",
        }),
      );

      expect(exit).toEqual(invalid("empty"));
    }),
  );

  it.effect("accepts a document and normalizes emoji", () =>
    Effect.gen(function* () {
      const exit = yield* prepareDocument(paragraph({ type: "text", text: "Ship it 🚀" }));

      expect(exit).toEqual(
        Exit.succeed(
          paragraph(
            { type: "text", text: "Ship it " },
            { type: "emoji", attrs: { name: "rocket" } },
          ),
        ),
      );
    }),
  );

  it.effect.each([
    { label: "mention", document: paragraph({ type: "mention", attrs: { id: "m1" } }) },
    { label: "file", document: withBlock({ type: "file", attrs: { id: "f1" } }) },
    { label: "image", document: withBlock({ type: "image", attrs: { id: "i1" } }) },
    { label: "image placeholder", document: withBlock({ type: "imagePlaceholder" }) },
    { label: "poll", document: withBlock({ type: "poll" }) },
    { label: "integration block", document: withBlock(INTEGRATION_BLOCK_NODE) },
  ])("rejects a $label node", ({ document }) =>
    Effect.gen(function* () {
      expect(yield* prepareDocument(document)).toEqual(invalid("unsupported-node"));
    }),
  );

  it.effect.each(STREAM_UNSUPPORTED_NODE_TYPES)(
    "rejects every shared unsupported %s node",
    (type) =>
      Effect.gen(function* () {
        expect(yield* prepareDocument(withBlock({ type }))).toEqual(invalid("unsupported-node"));
      }),
  );

  it.effect("rejects an unsafe link", () =>
    Effect.gen(function* () {
      const exit = yield* prepareDocument(
        paragraph({
          type: "text",
          text: "click",
          marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
        }),
      );

      expect(exit).toEqual(invalid("invalid-document"));
    }),
  );

  it.effect("rejects an unknown emoji name", () =>
    Effect.gen(function* () {
      const exit = yield* prepareDocument(
        paragraph({ type: "emoji", attrs: { name: "not-a-real-emoji-name" } }),
      );

      expect(exit).toEqual(invalid("invalid-document"));
    }),
  );

  it.effect("rejects an empty document and an unknown node", () =>
    Effect.gen(function* () {
      expect(yield* prepareDocument({ type: "doc", content: [] })).toEqual(invalid("empty"));
      expect(
        yield* prepareDocument({
          type: "doc",
          content: [{ type: "table", content: [{ type: "text", text: "x" }] }],
        }),
      ).toEqual(invalid("invalid-document"));
    }),
  );
});
