import type { JSONContent } from "@tiptap/core";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";

interface ConversationTitleRow {
  readonly title?: unknown;
  readonly aiGeneratedTitle?: string | null | undefined;
}

export const conversationRowTitle = (post: ConversationTitleRow | null | undefined) =>
  conversationTitleText({
    written: plainTextFromContent(post?.title as JSONContent | undefined),
    machine: post?.aiGeneratedTitle,
  });
