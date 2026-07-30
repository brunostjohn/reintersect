import type { JSONContent } from "@tiptap/core";
import { Effect } from "effect";
import { InvalidTiptapContentError } from "#errors/index.ts";
import { getContentStatus } from "#isomorphic/index.ts";

export const isValidTiptapContent = Effect.fn("isValidTiptapContent")(function* (
  content: JSONContent,
) {
  const { hasPlaceholder, isEmpty } = getContentStatus(content);

  if (isEmpty) {
    return yield* Effect.fail(new InvalidTiptapContentError({ message: "Content is empty" }));
  }

  if (hasPlaceholder) {
    return yield* Effect.fail(
      new InvalidTiptapContentError({ message: "Content has placeholder nodes" }),
    );
  }
});
