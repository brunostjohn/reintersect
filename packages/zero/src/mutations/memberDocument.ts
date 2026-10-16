import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { InvalidArgumentException } from "#effect/errors";

interface ValidateMemberDocumentOptions {
  type: TiptapContentType;
  document: unknown;
}

export const validateMemberDocument = Effect.fn("memberDocument.validate.client")(
  ({ type, document }: ValidateMemberDocumentOptions) =>
    validateTiptapDocument({ type, document }).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(
          new InvalidArgumentException({
            argumentName: type === "title" ? "title" : "content",
            message: "Remove unsupported content and try again",
          }),
        ),
      ),
    ),
);
