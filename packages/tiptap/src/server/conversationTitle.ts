import type { JSONContent } from "@tiptap/core";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { Effect, Option } from "effect";
import { convertToMarkdown, convertToPlainText } from "./convert";

interface ConversationTitleSource {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

interface ConversationTitlePlainTextOptions {
  readonly assetMarkers?: boolean;
}

export const conversationTitlePlainText = Effect.fn("conversationTitlePlainText")(function* (
  { title, aiGeneratedTitle }: ConversationTitleSource,
  options: ConversationTitlePlainTextOptions = {},
) {
  const written = yield* convertToPlainText("title", title, options);

  return Option.getOrElse(conversationTitleText({ written, machine: aiGeneratedTitle }), () => "");
});

export const conversationTitleMarkdown = Effect.fn("conversationTitleMarkdown")(function* ({
  title,
  aiGeneratedTitle,
}: ConversationTitleSource) {
  const written = yield* convertToMarkdown("title", title);

  return Option.getOrElse(conversationTitleText({ written, machine: aiGeneratedTitle }), () => "");
});
