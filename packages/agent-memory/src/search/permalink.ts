import type { MemorySourceKind } from "#schema/index";
import type { MemorySourceLinkKind } from "./types";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Option } from "effect";

export interface MemoryProvenanceLink {
  readonly sourceKind: MemorySourceKind;
  readonly conversation: { readonly id: string; readonly title: string | null } | null;
  readonly post: { readonly id: string; readonly team: { readonly slug: string } } | null;
  readonly reply: { readonly id: string; readonly repliesToId: string | null } | null;
}

const DEFAULT_CONVERSATION_LABEL = "Conversation";

interface MemorySourceView {
  readonly link: MemorySourceLinkKind;
  readonly label: string | null;
}

const SOURCE_VIEW = {
  agentConversation: { link: "conversation", label: null },
  manual: { link: "conversation", label: null },
  codingCommand: { link: "command", label: "Command output" },
  post: { link: "post", label: DEFAULT_CONVERSATION_LABEL },
  reply: { link: "reply", label: "Reply" },
  decision: { link: "decision", label: "Decision" },
} as const satisfies Record<MemorySourceKind, MemorySourceView>;

export const memorySourceLinkKind = (sourceKind: MemorySourceKind) => SOURCE_VIEW[sourceKind].link;

export const memorySourcePermalink = ({ conversation, post, reply }: MemoryProvenanceLink) => {
  if (conversation !== null)
    return Option.some(
      getAgentConversationPermalink({ origin: appUrl, conversationId: conversation.id }),
    );

  if (post === null) return Option.none<string>();

  return Option.some(
    reply === null
      ? getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug })
      : getReplyPermalink({
          origin: appUrl,
          parentReplyId: reply.repliesToId,
          postId: post.id,
          replyId: reply.id,
          teamSlug: post.team.slug,
        }),
  );
};

export const memorySourceLabel = ({ conversation, sourceKind }: MemoryProvenanceLink) =>
  SOURCE_VIEW[sourceKind].label ?? conversation?.title ?? DEFAULT_CONVERSATION_LABEL;
