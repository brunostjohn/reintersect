import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import {
  detailsNode,
  documentNode,
  paragraphNode,
  textNode,
  textParagraphNode,
} from "#isomorphic/contentBuilders.ts";
import { type TiptapContentType, TiptapContentTypeSchema } from "#isomorphic/contentTypes.ts";
import { quoteNode } from "#isomorphic/quote/index.ts";
import { STORY_NODE } from "#isomorphic/story/attrs.ts";
import { TiptapContentSchema, validateTiptapDocument } from "#isomorphic/validators.ts";

const documentWith = (nodes: JSONContent[]): JSONContent =>
  documentNode([paragraphNode([textNode("Intro"), ...nodes])]);

const storyTitleNode: JSONContent = {
  type: STORY_NODE.title,
  attrs: { emoji: null },
  content: [textNode("Story")],
};

const canonicalDocument = (type: TiptapContentType) =>
  type === "story" ? documentNode([storyTitleNode, textParagraphNode("Intro")]) : documentWith([]);

const VIDEO_ATTRS = {
  id: "video_asset_1",
  title: "Walkthrough",
  size: 1024,
  type: "video/mp4",
  durationMs: 90_000,
  aspectRatio: "16:9",
};

const VIDEO_MOMENT_ATTRS = { assetId: "video_asset_1", timeMs: 12_000, label: "The fix" };

const videoDocument = (
  videoAttrs: Record<string, unknown>,
  momentAttrs: Record<string, unknown>,
): JSONContent =>
  documentNode([
    { type: "video", attrs: videoAttrs },
    paragraphNode([textNode("See "), { type: "videoMoment", attrs: momentAttrs }]),
  ]);

const detailsDocument = documentNode([
  detailsNode({ title: "Context", content: [textParagraphNode("Details")] }),
]);

const tableCell = (attrs: Record<string, unknown> = {}, content = [textParagraphNode("x")]) => ({
  type: "tableCell",
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
  content,
});

const tableDocument = (...rows: ReadonlyArray<JSONContent>[]): JSONContent =>
  documentNode([
    textParagraphNode("Intro"),
    { type: "table", content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })) },
  ]);

describe("Tiptap document validation", () => {
  it.effect("rejects media in resolution notes at the validation boundary", () =>
    Effect.forEach(
      ["image", "file", "mediaPlaceholder", "imagePlaceholder", "filePlaceholder"],
      (type) =>
        validateTiptapDocument({
          type: "resolutionNote",
          document: documentNode([{ type, attrs: { src: "https://example.com/image.gif" } }]),
        }).pipe(
          Effect.either,
          Effect.tap((result) => Effect.sync(() => expect(Either.isLeft(result)).toBe(true))),
        ),
    ),
  );

  it.effect("accepts a canonical document for every content type", () =>
    Effect.forEach(TiptapContentTypeSchema.literals, (type) =>
      validateTiptapDocument({ type, document: canonicalDocument(type) }),
    ).pipe(
      Effect.tap((documents) =>
        Effect.sync(() => expect(documents).toHaveLength(TiptapContentTypeSchema.literals.length)),
      ),
    ),
  );

  it.effect("accepts decision details only for decision documents", () =>
    Effect.gen(function* () {
      const decision = yield* validateTiptapDocument({
        type: "decisions",
        document: detailsDocument,
      }).pipe(Effect.either);
      const post = yield* validateTiptapDocument({
        type: "posts",
        document: detailsDocument,
      }).pipe(Effect.either);

      expect(Either.isRight(decision)).toBe(true);
      expect(Either.isLeft(post)).toBe(true);
      if (Either.isLeft(post)) expect(String(post.left)).toContain("Unknown node type: details");
    }),
  );

  it.effect("rejects unknown nodes", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "decisions",
        document: documentWith([{ type: "futureWidget", attrs: { anything: true } }]),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain("Unknown node type: futureWidget");
      }
    }),
  );

  it.effect("rejects invalid nesting", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "paragraph" }] }],
        },
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) expect(String(result.left)).toContain("Invalid content");
    }),
  );

  it.effect("rejects a non-document root", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: { type: "paragraph", content: [{ type: "text", text: "Not a document" }] },
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) expect(String(result.left)).toContain("Expected doc root node");
    }),
  );

  it.effect("rejects malformed semantic mention attributes with their document path", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "comments",
        document: documentWith([
          { type: "mention", attrs: { itemType: "person", id: null, text: "Fabia" } },
        ]),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain('["content"][0]["content"][1]["attrs"]');
      }
    }),
  );

  it.effect("accepts a custom emoji in every sendable content type", () =>
    Effect.forEach(["posts", "comments", "messages", "title", "agentPrompt"] as const, (type) =>
      validateTiptapDocument({
        type,
        document: documentWith([{ type: "customEmoji", attrs: { id: "emoji-1", name: "party" } }]),
      }),
    ).pipe(Effect.tap((documents) => Effect.sync(() => expect(documents).toHaveLength(5)))),
  );

  it.effect("accepts a reference block in posts, replies and chat messages", () =>
    Effect.forEach(["posts", "comments", "messages"] as const, (type) =>
      validateTiptapDocument({
        type,
        document: {
          type: "doc",
          content: [
            {
              type: "referenceBlock",
              attrs: {
                provider: "github",
                identifier: "reintersect/reintersect#7",
                url: "https://github.com/reintersect/reintersect/pull/7",
                title: null,
              },
            },
          ],
        },
      }),
    ).pipe(Effect.tap((documents) => Effect.sync(() => expect(documents).toHaveLength(3)))),
  );

  it.effect("rejects a custom emoji whose name is invalid with its attrs path", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "comments",
        document: documentWith([
          { type: "customEmoji", attrs: { id: "emoji-1", name: "Bad Name" } },
        ]),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain('["content"][0]["content"][1]["attrs"]');
      }
    }),
  );

  it.effect("accepts video and video moment nodes with valid attributes", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: videoDocument(VIDEO_ATTRS, VIDEO_MOMENT_ATTRS),
      }).pipe(Effect.either);

      expect(Either.isRight(result)).toBe(true);
    }),
  );

  it.effect("rejects a video without an id at the video node path", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: videoDocument({ ...VIDEO_ATTRS, id: null }, VIDEO_MOMENT_ATTRS),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain('["content"][0]["attrs"]');
        expect(String(result.left)).toContain('["id"]');
      }
    }),
  );

  it.effect("rejects a video moment with a negative time", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: videoDocument(VIDEO_ATTRS, { ...VIDEO_MOMENT_ATTRS, timeMs: -1 }),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain('["content"][1]["content"][1]["attrs"]');
        expect(String(result.left)).toContain('["timeMs"]');
      }
    }),
  );

  it.effect("rejects a video moment label longer than 200 characters", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: videoDocument(VIDEO_ATTRS, { ...VIDEO_MOMENT_ATTRS, label: "a".repeat(201) }),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain('["content"][1]["content"][1]["attrs"]');
        expect(String(result.left)).toContain('["label"]');
      }
    }),
  );

  it.effect("accepts tables in posts, comments and stories only", () =>
    Effect.gen(function* () {
      const document = tableDocument(
        [
          { ...tableCell({ colwidth: [120], align: "right" }), type: "tableHeader" },
          tableCell({ colspan: 2, colwidth: [40, 1200] }),
        ],
        [tableCell({ rowspan: 20 }), tableCell(), tableCell()],
      );
      const accepted = yield* Effect.forEach(["posts", "comments"] as const, (type) =>
        validateTiptapDocument({ type, document }).pipe(Effect.either),
      );
      const story = yield* validateTiptapDocument({
        type: "story",
        document: { ...document, content: [storyTitleNode, ...(document.content ?? [])] },
      }).pipe(Effect.either);
      const rejected = yield* Effect.forEach(
        ["messages", "title", "decisions", "agentPrompt", "resolutionNote"] as const,
        (type) => validateTiptapDocument({ type, document }).pipe(Effect.either),
      );

      expect(accepted.every(Either.isRight)).toBe(true);
      expect(Either.isRight(story)).toBe(true);
      expect(rejected.every(Either.isLeft)).toBe(true);
    }),
  );

  it.effect("rejects table cell attributes out of range at the cell attrs path", () =>
    Effect.forEach(
      [
        { colwidth: [39] },
        { colwidth: [1201] },
        { colspan: 2, colwidth: [100] },
        { rowspan: 21 },
        { align: "justify" },
      ],
      (attrs) =>
        validateTiptapDocument({ type: "posts", document: tableDocument([tableCell(attrs)]) }).pipe(
          Effect.either,
          Effect.tap((result) =>
            Effect.sync(() => {
              expect(Either.isLeft(result)).toBe(true);
              if (Either.isLeft(result)) {
                expect(String(result.left)).toContain(
                  '["content"][1]["content"][0]["content"][0]["attrs"]',
                );
              }
            }),
          ),
        ),
    ),
  );

  it.effect("rejects a table wider than twenty columns at the table path", () =>
    Effect.gen(function* () {
      const result = yield* validateTiptapDocument({
        type: "comments",
        document: tableDocument(Array.from({ length: 21 }, () => tableCell())),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(String(result.left)).toContain("Tables can have at most 20 columns");
        expect(String(result.left)).toContain('["content"][1]');
      }
    }),
  );

  it.effect("rejects block content other than paragraphs inside a cell", () =>
    Effect.gen(function* () {
      const list = {
        type: "bulletList",
        content: [{ type: "listItem", content: [textParagraphNode("x")] }],
      };
      const result = yield* validateTiptapDocument({
        type: "posts",
        document: tableDocument([tableCell({}, [list])]),
      }).pipe(Effect.either);

      expect(Either.isLeft(result)).toBe(true);
    }),
  );

  it.effect("rejects a table inside a quote at the quote path", () =>
    Effect.forEach(["posts", "comments"] as const, (type) =>
      validateTiptapDocument({
        type,
        document: documentNode([
          quoteNode({
            source: { kind: "reply", id: "reply-1" },
            anchor: { exact: "Ship it", prefix: "", suffix: "", start: 0 },
            content: [
              textParagraphNode("Ship it"),
              { type: "table", content: [{ type: "tableRow", content: [tableCell()] }] },
            ],
          }),
          textParagraphNode("Agreed"),
        ]),
      }).pipe(
        Effect.flip,
        Effect.tap(({ message }) =>
          Effect.sync(() => {
            expect(message).toContain("Quotes cannot contain tables");
            expect(message).toContain('["content"][0]');
          }),
        ),
      ),
    ),
  );

  it("keeps lenient persistence decoding separate from extension validation", () => {
    const result = Schema.decodeUnknownEither(TiptapContentSchema)(
      documentWith([{ type: "futureWidget", attrs: { anything: true } }]),
    );

    expect(Either.isRight(result)).toBe(true);
  });
});
