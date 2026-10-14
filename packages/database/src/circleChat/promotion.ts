import { CIRCLE_AGENT_ACTOR_ID } from "#circleAgent";

export interface ChatPromotionPost {
  readonly fromChat: boolean;
  readonly promotedAt?: number | Date | null;
}

export const promotesChatConversation = (post: ChatPromotionPost, authorId: string) =>
  post.fromChat && post.promotedAt == null && authorId !== CIRCLE_AGENT_ACTOR_ID;

export interface ChatPromotionRowsOptions<At> {
  readonly post: { readonly id: string; readonly teamId: string };
  readonly eventId: string;
  readonly createdAt: At;
  readonly promotedByMemberId: string;
}

export const chatPromotionRows = <At>({
  post,
  eventId,
  createdAt,
  promotedByMemberId,
}: ChatPromotionRowsOptions<At>) => ({
  feedEvent: {
    id: eventId,
    teamId: post.teamId,
    postId: post.id,
    sortPath: eventId,
    activitySortPath: eventId,
  },
  post: { promotedAt: createdAt, promotedByMemberId },
});
