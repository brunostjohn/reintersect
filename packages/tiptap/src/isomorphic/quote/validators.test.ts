import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import { TiptapContentSchema, validateTiptapDocument } from "#isomorphic/validators.ts";
import { quoteNode } from "./attrs";

const anchor = { exact: "Ship it", prefix: "", suffix: "", start: 0 };
const source = { kind: "reply", id: "reply-1" } as const;
const quotedParagraph: JSONContent = {
  type: "paragraph",
  content: [{ type: "text", text: "Ship it" }],
};
const replyParagraph: JSONContent = {
  type: "paragraph",
  content: [{ type: "text", text: "Agreed" }],
};

const documentWith = (quote: JSONContent): JSONContent => ({
  type: "doc",
  content: [quote, replyParagraph],
});

const issueMessage = (document: JSONContent) =>
  validateTiptapDocument({ type: "comments", document }).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
  );

describe("Quote validation", () => {
  it.effect("accepts a well-formed quote in a comment", () =>
    Effect.gen(function* () {
      const document = documentWith(quoteNode({ source, anchor, content: [quotedParagraph] }));

      expect(yield* validateTiptapDocument({ type: "comments", document })).toEqual(document);
      expect(Either.isRight(Schema.decodeUnknownEither(TiptapContentSchema)(document))).toBe(true);
    }),
  );

  it.effect("accepts a well-formed quote in a post", () =>
    Effect.gen(function* () {
      const document = documentWith(quoteNode({ source, anchor, content: [quotedParagraph] }));

      expect(yield* validateTiptapDocument({ type: "posts", document })).toEqual(document);
    }),
  );

  it.effect("accepts a quote of a video moment", () =>
    Effect.gen(function* () {
      const document = documentWith(
        quoteNode({
          source: { kind: "video", id: "upload-1", timeMs: 42_000, label: "Demo" },
          anchor,
          content: [quotedParagraph],
        }),
      );

      expect(yield* validateTiptapDocument({ type: "comments", document })).toEqual(document);
    }),
  );

  it.effect("accepts a quote of a 1:1 call in a direct message", () =>
    Effect.gen(function* () {
      const document = documentWith(
        quoteNode({
          source: {
            kind: "call",
            id: "call-1",
            postId: null,
            fromSeq: 4,
            toSeq: 4,
            startMs: 872_000,
            spokenAt: 1_790_000_872_000,
          },
          anchor,
          content: [quotedParagraph],
        }),
      );

      expect(yield* validateTiptapDocument({ type: "messages", document })).toEqual(document);
    }),
  );

  it.effect("rejects quotes outside posts, comments and direct messages", () =>
    Effect.forEach(["agentPrompt"] as const, (type) =>
      validateTiptapDocument({
        type,
        document: documentWith(quoteNode({ source, anchor, content: [quotedParagraph] })),
      }).pipe(
        Effect.either,
        Effect.map((result) => expect(Either.isLeft(result)).toBe(true)),
      ),
    ),
  );

  it.effect("reports malformed quote attrs", () =>
    issueMessage(
      documentWith({
        type: "quote",
        attrs: { source: { kind: "decision", id: "" }, anchor },
        content: [quotedParagraph],
      }),
    ).pipe(Effect.map((message) => expect(message).toContain("attrs"))),
  );

  it.effect("reports a video quote without its moment", () =>
    issueMessage(
      documentWith({
        type: "quote",
        attrs: { source: { kind: "video", id: "upload-1" }, anchor },
        content: [quotedParagraph],
      }),
    ).pipe(Effect.map((message) => expect(message).toContain("attrs"))),
  );

  it.effect("reports files and images inside quotes", () =>
    issueMessage(
      documentWith(
        quoteNode({
          source,
          anchor,
          content: [quotedParagraph, { type: "image", attrs: { id: "upload-1" } }],
        }),
      ),
    ).pipe(
      Effect.map((message) => expect(message).toContain("Quotes cannot contain files or images")),
    ),
  );

  it.effect("reports nested quotes", () =>
    issueMessage(
      documentWith(
        quoteNode({
          source,
          anchor,
          content: [quoteNode({ source, anchor, content: [quotedParagraph] })],
        }),
      ),
    ).pipe(Effect.map((message) => expect(message).toContain("Quotes cannot be nested"))),
  );
});
