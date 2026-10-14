import type { JSONContent } from "@tiptap/core";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import removeMarkdown from "remove-markdown";
import { contentToPlainText } from "#svelte/contentToPlainText.ts";

export const getMentionDisplayLabel = (
  currentLabel: string | null | undefined,
  fallbackLabel: string,
) => currentLabel ?? fallbackLabel;

interface ConversationTitleSource {
  readonly title?: unknown;
  readonly aiGeneratedTitle?: string | null | undefined;
}

const writtenTitle = (title: unknown) =>
  title ? removeMarkdown(contentToPlainText(title as JSONContent, "title")) : undefined;

export const conversationTitleLabel = (
  conversation: ConversationTitleSource | null | undefined,
  fallbackLabel: string,
) =>
  Option.getOrElse(
    conversationTitleText({
      written: writtenTitle(conversation?.title),
      machine: conversation?.aiGeneratedTitle,
    }),
    () => fallbackLabel,
  );

export const conversationTitleContent = (
  conversation: ConversationTitleSource,
  fallbackLabel: string,
) =>
  Option.match(
    conversationTitleText({ written: writtenTitle(conversation.title), machine: undefined }),
    {
      onSome: () => conversation.title as JSONContent,
      onNone: () =>
        textDocument(
          Option.getOrElse(
            conversationTitleText({ written: undefined, machine: conversation.aiGeneratedTitle }),
            () => fallbackLabel,
          ),
        ),
    },
  );
