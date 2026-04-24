import type { JSONContent } from "@tiptap/core";
import { getContentStatus } from "@reintersect/ui/extensions";
import { Effect } from "effect";
import { InvalidTiptapContentError } from "@/errors";

export const isValidTiptapContent = Effect.fn("isValidTiptapContent")(function* (
  content: JSONContent,
) {
  const { hasPlaceholder, isEmpty } = getContentStatus(content as JSONContent);

  if (isEmpty) {
    yield* Effect.fail(new InvalidTiptapContentError({ message: "Content is empty" }));
  }

  if (hasPlaceholder) {
    yield* Effect.fail(new InvalidTiptapContentError({ message: "Content has placeholder nodes" }));
  }
});
