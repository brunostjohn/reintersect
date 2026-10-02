import type { AssistantTextMessageRow } from "@reintersect/database/agentTranscript/prisma";
import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import { assistantTextParts } from "@reintersect/database/agentTranscript/prisma";
import { neutralizeSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect } from "effect";
import { assistantText } from "#memory/transcript";

export const AGENT_MESSAGE_TEXT_MAX_CHARS = 4000;

export const safeMessageText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, [])))
    .trim()
    .slice(0, AGENT_MESSAGE_TEXT_MAX_CHARS);

const convertSafely = (span: string, kind: TiptapContentType) =>
  Effect.fn(span)(function* (content: JSONContent) {
    return safeMessageText(yield* convertToPlainText(kind, content));
  });

export const userMessageText = convertSafely("meilisearch.agentUserMessageText", "messages");

export const assistantMessageText = (row: AssistantTextMessageRow) =>
  safeMessageText(assistantText(assistantTextParts(row)));

export const postBodyText = convertSafely("meilisearch.postMessageText", "posts");

export const replyBodyText = convertSafely("meilisearch.replyMessageText", "comments");

export const messageTitleText = convertSafely("meilisearch.agentMessageTitleText", "title");
