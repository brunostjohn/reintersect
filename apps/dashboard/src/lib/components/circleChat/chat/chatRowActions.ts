import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { ChatReplyTarget } from "./chatInteraction.svelte";
import { m } from "@reintersect/copy/messages";
import { chatMessagePath, getConversationPermalink } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic/plainText";
import { QUOTE_NODE_TYPE } from "@reintersect/tiptap/isomorphic/quote/attrs";
import { toast } from "svelte-sonner";

interface MessageLinkOptions {
  readonly teamSlug: string;
  readonly messageId: string;
}

interface ConversationLinkOptions {
  readonly teamSlug: string;
  readonly postId: string;
}

export const replyTargetOf = (row: ChatMessageRow): ChatReplyTarget => ({
  kind: "message",
  messageId: row.messageId,
  streamEntryId: row.entryId,
  author: row.author,
  snippet: plainTextFromContent(row.content, { ignoreBlocks: [QUOTE_NODE_TYPE] }),
  attachmentCount: row.attachments.length,
});

const copyLink = (link: string) => {
  void navigator.clipboard.writeText(link).then(
    () => toast.success(m.circle_chat_stream_link_copied()),
    () => toast.error(m.common_feedback_couldnt_copy_link()),
  );
};

export const copyMessageLink = ({ teamSlug, messageId }: MessageLinkOptions) =>
  copyLink(new URL(chatMessagePath({ teamSlug, messageId }), window.location.origin).toString());

export const copyConversationLink = ({ teamSlug, postId }: ConversationLinkOptions) =>
  copyLink(getConversationPermalink({ origin: window.location.origin, teamSlug, postId }));
