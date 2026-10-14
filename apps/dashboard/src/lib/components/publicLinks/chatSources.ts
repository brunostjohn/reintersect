import type { PublicLinkSource } from "@reintersect/effect/publicLinks";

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

export interface ConversationLinkRow {
  readonly id: string;
  readonly teamId: string;
  readonly revision: number;
  readonly phaseChangedAt: number;
  readonly post?:
    | {
        readonly commentCount: number;
        readonly currentDecisionId: string | null;
        readonly appStreamId: string | null;
        readonly author?: { readonly kind: string } | undefined;
      }
    | undefined;
}

const hasNothingPublic = ({ commentCount, author }: NonNullable<ConversationLinkRow["post"]>) =>
  author?.kind === "agent" && commentCount === 0;

export const conversationPublicLinkSource = (card: ConversationLinkRow) =>
  ({
    kind: "chatConversation",
    postId: card.id,
    teamId: card.teamId,
    messageCount: card.post?.commentCount ?? 0,
    cardRevision: card.revision,
    phaseChangedAt: card.phaseChangedAt,
    currentDecisionId: card.post?.currentDecisionId ?? null,
    unsupported:
      card.post === undefined || card.post.appStreamId !== null || hasNothingPublic(card.post),
  }) satisfies PublicLinkSource;

export interface DecisionLinkPost {
  readonly id: string;
  readonly teamId: string;
  readonly commentCount: number;
  readonly appStreamId: string | null;
  readonly fromChat: boolean;
  readonly author?: { readonly kind: string } | undefined;
}

const decisionHeldBack = ({ appStreamId, author, fromChat, commentCount }: DecisionLinkPost) => {
  if (appStreamId !== null || author?.kind === "app") return true;
  if (author?.kind !== "agent") return false;

  return !fromChat || commentCount === 0;
};

export const decisionPublicLinkSource = (post: DecisionLinkPost, currentDecisionId: string) =>
  ({
    kind: "decision",
    postId: post.id,
    teamId: post.teamId,
    currentDecisionId,
    unsupported: decisionHeldBack(post),
  }) satisfies PublicLinkSource;
