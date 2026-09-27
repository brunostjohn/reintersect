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
import { TiptapContentTypeSchema } from "#isomorphic/contentTypes.ts";
import { TiptapContentSchema, validateTiptapDocument } from "#isomorphic/validators.ts";

const documentWith = (nodes: JSONContent[]): JSONContent =>
  documentNode([paragraphNode([textNode("Intro"), ...nodes])]);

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
      validateTiptapDocument({ type, document: documentWith([]) }),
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

  it("keeps lenient persistence decoding separate from extension validation", () => {
    const result = Schema.decodeUnknownEither(TiptapContentSchema)(
      documentWith([{ type: "futureWidget", attrs: { anything: true } }]),
    );

    expect(Either.isRight(result)).toBe(true);
  });
});
