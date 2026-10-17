import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { PostCountsSource } from "@reintersect/zero/helpers";
import { postCounts } from "@reintersect/zero/helpers";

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
