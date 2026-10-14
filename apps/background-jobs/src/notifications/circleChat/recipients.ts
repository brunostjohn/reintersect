import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { loadChatNotificationCircle } from "#notifications/circleChat/circle";
import {
  ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
  activeUnmutedNotificationTeamMemberWhere,
  JOINED_TEAM_MEMBER_WHERE,
} from "#notifications/notificationRecipientEligibility";
import { resolvePostActivityRecipients } from "#notifications/postNotificationRecipients";

const notMutedPost = (postId: string) =>
  ({
    NOT: { postSubscriptions: { some: { postId, notificationPreference: "muted" } } },
  }) satisfies Prisma.TeamMemberWhereInput;

const notMutedThread = (threadRootId: string) =>
  ({
    NOT: {
      teamMessageBoardPostCommentThreadSubscribers: {
        some: { commentId: threadRootId, notificationsMuted: true },
      },
    },
  }) satisfies Prisma.TeamMemberWhereInput;

const inConversation = (postId: string) =>
  ({
    OR: [
      { member: { conversationMemberships: { some: { postId, participant: true } } } },
      { postSubscriptions: { some: { postId, notificationPreference: "following" } } },
    ],
  }) satisfies Prisma.TeamMemberWhereInput;

const withoutActor = (memberIds: ReadonlyArray<string>, actorId: string | undefined) =>
  Array.filter(memberIds, (memberId) => memberId !== actorId);

export interface ChatBurstRecipientsOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly repliesToId: string | null;
  readonly actorId: string | undefined;
}

export const resolveChatBurstRecipients = Effect.fn("circleChat.notifications.burstRecipients")(
  function* ({ teamId, postId, repliesToId, actorId }: ChatBurstRecipientsOptions) {
    const db = yield* PrismaService;
    const now = yield* Clock.currentTimeMillis;

    const members = yield* db.teamMember.findMany({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        teamId,
        AND: [
          notMutedPost(postId),
          ...Option.toArray(Option.map(Option.fromNullable(repliesToId), notMutedThread)),
        ],
        OR: [
          { chatNotificationMode: "everything", ...JOINED_TEAM_MEMBER_WHERE },
          { chatNotificationMode: "conversations", ...inConversation(postId) },
        ],
      },
      select: { memberId: true },
    });

    return withoutActor(
      Array.map(members, ({ memberId }) => memberId),
      actorId,
    );
  },
);

export const resolveLoopDigestRecipients = Effect.fn("circleChat.notifications.loopRecipients")(
  function* (teamId: string) {
    const db = yield* PrismaService;
    const now = yield* Clock.currentTimeMillis;

    const members = yield* db.teamMember.findMany({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        ...JOINED_TEAM_MEMBER_WHERE,
        teamId,
        chatNotificationMode: { in: ["everything", "conversations"] },
      },
      select: { memberId: true },
    });

    return Array.map(members, ({ memberId }) => memberId);
  },
);

export interface ActiveCircleMemberOptions {
  readonly teamId: string;
  readonly memberId: string;
}

export const isActiveCircleMember = Effect.fn("circleChat.notifications.isActiveMember")(
  function* ({ teamId, memberId }: ActiveCircleMemberOptions) {
    const db = yield* PrismaService;

    const member = yield* db.teamMember.findFirst({
      where: { ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE, teamId, memberId },
      select: { memberId: true },
    });

    return member !== null;
  },
);

export interface ConversationActivityRecipientsOptions extends ChatBurstRecipientsOptions {
  readonly replyId: string;
}

export const resolveConversationActivityRecipients = Effect.fn(
  "circleChat.notifications.conversationActivityRecipients",
)(function* (options: ConversationActivityRecipientsOptions) {
  const circle = yield* loadChatNotificationCircle(options.teamId);

  return yield* pipe(
    circle,
    Option.match({
      onNone: () =>
        resolvePostActivityRecipients({
          actorId: options.actorId,
          excludedMemberIds: [],
          repliesToId: options.repliesToId,
          replyId: options.replyId,
        }),
      onSome: () => resolveChatBurstRecipients(options),
    }),
  );
});
