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

  it("keeps lenient persistence decoding separate from extension validation", () => {
    const result = Schema.decodeUnknownEither(TiptapContentSchema)(
      documentWith([{ type: "futureWidget", attrs: { anything: true } }]),
    );

    expect(Either.isRight(result)).toBe(true);
  });
});
