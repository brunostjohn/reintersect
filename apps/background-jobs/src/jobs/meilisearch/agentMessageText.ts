import type { AssistantTextMessageRow } from "@reintersect/database/agentTranscript/prisma";
import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { ConvertOptions } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import { assistantTextParts } from "@reintersect/database/agentTranscript/prisma";
import { neutralizeSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { conversationTitlePlainText, convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, flow } from "effect";
import { assistantText } from "#memory/transcript";
import { assetText } from "./assetText";

export const AGENT_MESSAGE_TEXT_MAX_CHARS = 4000;

export const safeMessageText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, [])))
    .trim()
    .slice(0, AGENT_MESSAGE_TEXT_MAX_CHARS);

const convertSafely = (span: string, kind: TiptapContentType) =>
  Effect.fn(span)(function* (content: JSONContent, options: ConvertOptions = {}) {
    return safeMessageText(yield* convertToPlainText(kind, content, options));
  });

export const userMessageText = convertSafely("meilisearch.agentUserMessageText", "messages");

export const messageAssetText = flow(assetText, safeMessageText);

export const assistantMessageText = (row: AssistantTextMessageRow) =>
  safeMessageText(assistantText(assistantTextParts(row)));

export const postBodyText = convertSafely("meilisearch.postMessageText", "posts");

export const replyBodyText = convertSafely("meilisearch.replyMessageText", "comments");

interface MessageTitleSource {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

export const messageTitleText = Effect.fn("meilisearch.agentMessageTitleText")(function* (
  conversation: MessageTitleSource,
) {
  return safeMessageText(yield* conversationTitlePlainText(conversation));
});
