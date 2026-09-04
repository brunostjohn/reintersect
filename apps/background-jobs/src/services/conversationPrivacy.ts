import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect } from "effect";

export const conversationPrivacySelect = {
  memberId: true,
  hasMultipleParticipants: true,
  _count: { select: { sharedWithMembers: true, sharedWithCircles: true } },
} satisfies Prisma.MemberAgentConversationSelect;

export interface ConversationPrivacySource {
  readonly memberId: string;
  readonly hasMultipleParticipants: boolean;
  readonly _count: {
    readonly sharedWithMembers: number;
    readonly sharedWithCircles: number;
  };
}

/**
 * A conversation is private when the requester owns it, nobody else has ever
 * replied in it, and no member or circle holds a share grant. Personal
 * environment variables and the recent activity tool both hang off this one
 * predicate so they can never disagree.
 */
export const isPrivateConversation = (
  conversation: ConversationPrivacySource | null,
  requesterMemberId: string,
) =>
  conversation !== null &&
  conversation.memberId === requesterMemberId &&
  !conversation.hasMultipleParticipants &&
  conversation._count.sharedWithMembers === 0 &&
  conversation._count.sharedWithCircles === 0;

export const loadConversationPrivacy = Effect.fn("conversationPrivacy.load")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: conversationPrivacySelect,
  });

  return isPrivateConversation(conversation, currentUser.memberId);
});
