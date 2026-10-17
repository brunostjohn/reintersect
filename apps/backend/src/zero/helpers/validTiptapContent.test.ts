import { describe, expect, it } from "@effect/vitest";
import { InvalidTiptapContentError } from "@reintersect/tiptap/errors";
import { isValidTiptapContent } from "@reintersect/tiptap/utils";
import {
  createContentWithFile,
  createContentWithImage,
  emptyContent,
  emptyParagraphContent,
  filePlaceholderContent,
  imagePlaceholderContent,
  validParagraphContent,
} from "@reintersect/zero/test";
import { Effect, Equal, Exit } from "effect";

describe("isValidTiptapContent", () => {
  it.effect(
    "should reject empty doc content",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(emptyContent).pipe(Effect.exit);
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
      const result = yield* isValidTiptapContent(emptyParagraphContent).pipe(Effect.exit);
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
      const result = yield* isValidTiptapContent(filePlaceholderContent).pipe(Effect.exit);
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
      const result = yield* isValidTiptapContent(imagePlaceholderContent).pipe(Effect.exit);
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
      const result = yield* isValidTiptapContent(validParagraphContent).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect(
    "should accept content with completed file upload",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(createContentWithFile("file-1")).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect(
    "should accept content with completed image upload",
    Effect.fn(function* () {
      const result = yield* isValidTiptapContent(createContentWithImage("img-1")).pipe(Effect.exit);
      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );
});
