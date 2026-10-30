import type { PromotionFile, PromotionMessage } from "#chatImport/promotionContent";
import { m } from "@reintersect/copy/messages";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Option, String } from "effect";
import { messageDocument } from "#chatImport/promotionContent";

const UNAVAILABLE_FILE_STATUSES: ReadonlyArray<PromotionFile["status"]> = ["failed", "skipped"];

export interface ChatMessageDocumentOptions {
  readonly message: PromotionMessage;
  readonly files: ReadonlyArray<PromotionFile>;
}

export const chatMessageDocument = ({ message, files }: ChatMessageDocumentOptions) => {
  const own = Array.filter(files, ({ messageId }) => messageId === message.id);
  const unavailable =
    Array.isNonEmptyReadonlyArray(own) &&
    Array.every(own, ({ status }) => Array.contains(UNAVAILABLE_FILE_STATUSES, status)) &&
    String.isEmpty(String.trim(message.plainText));

  return messageDocument({ type: "comments", message, files }).pipe(
    Effect.flatMap((document) =>
      Effect.if(Option.isNone(document) && unavailable, {
        onTrue: () =>
          validateTiptapDocument({
            type: "comments",
            document: documentNode([
              paragraphNode([
                textNode(
                  m.chat_import_files_unavailable_placeholder({
                    count: own.length,
                    provider: message.provider,
                  }),
                  [{ type: "italic" }],
                ),
              ]),
            ]),
          }).pipe(Effect.option),
        onFalse: () => Effect.succeed(document),
      }),
    ),
  );
};
