import type { ConvertContext, ConvertedMessage } from "@reintersect/chat-import";
import type { SlackExportMessage } from "#schema";
import { blocksPlainText } from "@reintersect/chat-import/tiptap";
import { documentNode, textDocument, validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import { entityLabelsFromText } from "./entities.ts";
import { mrkdwnToBlocks } from "./mrkdwn.ts";
import { hasUnsupportedRichText, richTextToBlocks } from "./richText.ts";

export { shortcodeToUnicode, unicodeToShortcode } from "./emoji.ts";
export { convertReactions } from "./reactions.ts";

const plainTextFallback = (plainText: string): ConvertedMessage => {
  const lines = Array.filter(
    Array.map(plainText.split("\n"), (line) => line.trim()),
    (line) => line.length > 0,
  );

  return {
    content: Option.map(Option.liftPredicate(lines, Array.isNonEmptyReadonlyArray), textDocument),
    plainText,
  };
};

const messageBlocks = (message: SlackExportMessage, context: ConvertContext) => {
  const text = message.text ?? "";
  const scope = { context, labels: entityLabelsFromText(text), marks: [] };
  const blocks = message.blocks ?? [];

  if (hasUnsupportedRichText(blocks)) return mrkdwnToBlocks(text, scope);

  const richBlocks = richTextToBlocks(blocks, scope);

  return Array.isNonEmptyReadonlyArray(richBlocks) ? richBlocks : mrkdwnToBlocks(text, scope);
};

export const convertMessage = Effect.fnUntraced(function* (
  message: SlackExportMessage,
  context: ConvertContext,
) {
  const blocks = messageBlocks(message, context);
  const plainText = blocksPlainText(blocks);

  if (!Array.isNonEmptyReadonlyArray(blocks)) return plainTextFallback(plainText);

  return yield* validateTiptapDocument({ type: "comments", document: documentNode(blocks) }).pipe(
    Effect.map((document): ConvertedMessage => ({ content: Option.some(document), plainText })),
    Effect.catchTag("ParseError", () => Effect.succeed(plainTextFallback(plainText))),
  );
});
