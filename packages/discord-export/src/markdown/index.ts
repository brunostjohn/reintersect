import type { ConvertedMessage } from "@reintersect/chat-import";
import type { DiscordConvertContext, DiscordMessage } from "#types";
import { blocksPlainText } from "@reintersect/chat-import/tiptap";
import { documentNode, textDocument, validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import { classifyDiscordMessage } from "#message";
import { messageBlocks } from "./extras.ts";
import { renderBlocks } from "./render.ts";

export { DISCORD_SPOILER_TEXT } from "./render.ts";
export { hasDiscordSpoiler } from "./spoilers.ts";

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

export const convertDiscordMessage = Effect.fnUntraced(function* (
  message: DiscordMessage,
  context: DiscordConvertContext,
) {
  const scope = {
    context,
    marks: [],
    mentionLabels: new Map(
      Array.map(message.mentions, (mention) => [mention.id, mention.displayName] as const),
    ),
  };
  const includeEmbeds = classifyDiscordMessage(message) === "bot";
  const blocks = renderBlocks(messageBlocks({ message, includeEmbeds }), scope);
  const plainText = blocksPlainText(blocks);

  if (!Array.isNonEmptyReadonlyArray(blocks)) return plainTextFallback(plainText);

  return yield* validateTiptapDocument({ type: "comments", document: documentNode(blocks) }).pipe(
    Effect.map((document): ConvertedMessage => ({ content: Option.some(document), plainText })),
    Effect.catchTag("ParseError", () => Effect.succeed(plainTextFallback(plainText))),
  );
});
