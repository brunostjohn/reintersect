import { describe, expect, it } from "@effect/vitest";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { isValidTiptapContent } from "@/utils/validTiptapContent";

const emptyDoc = { type: "doc", content: [] };

const emptyParagraph = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

const validText = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }],
};

const filePlaceholder = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "See attached" }] },
    {
      type: "filePlaceholder",
      attrs: { id: "placeholder-1", title: "test.pdf", type: "application/pdf" },
    },
  ],
};

const imagePlaceholder = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Check this out" }] },
    {
      type: "imagePlaceholder",
      attrs: { id: "placeholder-1", title: "photo.png", type: "image/png" },
    },
  ],
};

const contentWithFile = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "See attached" }] },
    {
      type: "file",
      attrs: { id: "file-1", title: "doc.pdf", size: 1024, type: "application/pdf" },
    },
  ],
};

const contentWithImage = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Check this" }] },
    { type: "image", attrs: { id: "img-1", title: "photo.png", src: null } },
  ],
};

describe("isValidTiptapContent", () => {
  it.effect(
    "should reject empty doc content",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(emptyDoc).pipe(Effect.exit);
      expect(
        Equal.equals(
          result,
          Exit.fail(new InvalidTiptapContentError({ message: "Content is empty" })),
        ),
      ).toBe(true);
    }),
  );

  it.effect(
    "should reject doc with only empty paragraphs",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(emptyParagraph).pipe(Effect.exit);
      expect(
        Equal.equals(
          result,
          Exit.fail(new InvalidTiptapContentError({ message: "Content is empty" })),
        ),
      ).toBe(true);
    }),
  );

  it.effect(
    "should reject content with filePlaceholder nodes",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(filePlaceholder).pipe(Effect.exit);
      expect(
        Equal.equals(
          result,
          Exit.fail(new InvalidTiptapContentError({ message: "Content has placeholder nodes" })),
        ),
      ).toBe(true);
    }),
  );

  it.effect(
    "should reject content with imagePlaceholder nodes",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(imagePlaceholder).pipe(Effect.exit);
      expect(
        Equal.equals(
          result,
          Exit.fail(new InvalidTiptapContentError({ message: "Content has placeholder nodes" })),
        ),
      ).toBe(true);
    }),
  );

  it.effect(
    "should accept valid text content",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(validText).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect(
    "should accept content with completed file upload",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(contentWithFile).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect(
    "should accept content with completed image upload",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(contentWithImage).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );
});
