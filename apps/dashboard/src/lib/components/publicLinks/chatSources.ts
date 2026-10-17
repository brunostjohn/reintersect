import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { PostCountsSource } from "@reintersect/zero/helpers";
import { postCounts } from "@reintersect/zero/helpers";

export interface MessageLinkRow {
  readonly messageId: string;
  readonly editedAt: number | null;
}

export const messagePublicLinkSource = ({ messageId, editedAt }: MessageLinkRow, teamId: string) =>
  ({
    kind: "chatMessage",
    messageId,
    teamId,
    editedAt,
    unsupported: false,
  }) satisfies PublicLinkSource;

interface ConversationLinkPost extends PostCountsSource {
  readonly currentDecisionId: string | null;
  readonly appStreamId: string | null;
  readonly author?: { readonly kind: string } | undefined;
}

export interface ConversationLinkRow {
  readonly id: string;
  readonly teamId: string;
  readonly revision: number;
  readonly phaseChangedAt: number;
  readonly post?: ConversationLinkPost | undefined;
}

const hasNothingPublic = (post: ConversationLinkPost) =>
  post.author?.kind === "agent" && postCounts(post).commentCount === 0;

export const conversationPublicLinkSource = (card: ConversationLinkRow) =>
  ({
    kind: "chatConversation",
    postId: card.id,
    teamId: card.teamId,
    messageCount: card.post === undefined ? 0 : postCounts(card.post).commentCount,
    cardRevision: card.revision,
    phaseChangedAt: card.phaseChangedAt,
    currentDecisionId: card.post?.currentDecisionId ?? null,
    unsupported:
      card.post === undefined || card.post.appStreamId !== null || hasNothingPublic(card.post),
  }) satisfies PublicLinkSource;

export interface DecisionLinkPost extends PostCountsSource {
  readonly id: string;
  readonly teamId: string;
  readonly appStreamId: string | null;
  readonly fromChat: boolean;
  readonly author?: { readonly kind: string } | undefined;
}

const decisionHeldBack = (post: DecisionLinkPost) => {
  if (post.appStreamId !== null || post.author?.kind === "app") return true;
  if (post.author?.kind !== "agent") return false;

  return !post.fromChat || postCounts(post).commentCount === 0;
};

export const decisionPublicLinkSource = (post: DecisionLinkPost, currentDecisionId: string) =>
  ({
    kind: "decision",
    postId: post.id,
    teamId: post.teamId,
    currentDecisionId,
    unsupported: decisionHeldBack(post),
  }) satisfies PublicLinkSource;
