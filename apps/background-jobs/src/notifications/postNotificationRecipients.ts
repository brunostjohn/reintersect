import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import {
  activeUnmutedNotificationTeamMemberWhere,
  filterCircleNotificationAlertRecipients,
} from "#notifications/notificationRecipientEligibility";

interface GenericPostRecipientOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
}

interface FilterGenericPostRecipientsOptions extends GenericPostRecipientOptions {
  members: Array<{ memberId: string }>;
}

const filterGenericPostRecipients = ({
  actorId,
  excludedMemberIds,
  members,
}: FilterGenericPostRecipientsOptions) => {
  const excludedMemberIdSet = HashSet.fromIterable(excludedMemberIds);
  const allExcludedMemberIds = actorId
    ? HashSet.add(excludedMemberIdSet, actorId)
    : excludedMemberIdSet;

  return pipe(
    members,
    Array.filterMap(({ memberId }) =>
      HashSet.has(allExcludedMemberIds, memberId) ? Option.none() : Option.some(memberId),
    ),
  );
};

interface GetCircleMembersToNotifyOptions extends GenericPostRecipientOptions {
  postId: string;
}

const getCircleMembersToNotify = Effect.fn("PostNotification.getCircleMembersToNotify")(function* ({
  actorId,
  excludedMemberIds,
  postId,
}: GetCircleMembersToNotifyOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      notificationMode: "all",
      team: { posts: { some: { id: postId } } },
    },
    select: { memberId: true },
  });

  return filterGenericPostRecipients({
    actorId,
    excludedMemberIds,
    members,
  });
});

interface GetPostMembersToNotifyOptions extends GenericPostRecipientOptions {
  commentId: string;
  threadRootCommentId?: string;
}

const getPostMembersToNotify = Effect.fn("PostNotification.getPostMembersToNotify")(function* ({
  actorId,
  commentId,
  excludedMemberIds,
  threadRootCommentId,
}: GetPostMembersToNotifyOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const postForComment = { comments: { some: { id: commentId } } };
  const postFollow = {
    postSubscriptions: {
      some: {
        post: postForComment,
        OR: [
          { notificationPreference: "following" },
          { notificationPreference: null, receiveNotifications: true },
        ],
      },
    },
  } satisfies Prisma.TeamMemberWhereInput;
  const postMute = {
    NOT: {
      postSubscriptions: {
        some: {
          post: postForComment,
          OR: [
            { notificationPreference: "muted" },
            { notificationPreference: null, receiveNotifications: false },
          ],
        },
      },
    },
  } satisfies Prisma.TeamMemberWhereInput;
  const threadMute = threadRootCommentId
    ? ({
        NOT: {
          teamMessageBoardPostCommentThreadSubscribers: {
            some: {
              commentId: threadRootCommentId,
              OR: [
                { notificationsMuted: true },
                { notificationsMuted: null, receiveNotifications: false },
              ],
            },
          },
        },
      } satisfies Prisma.TeamMemberWhereInput)
    : undefined;
  const legacyThreadFollow = threadRootCommentId
    ? ({
        teamMessageBoardPostCommentThreadSubscribers: {
          some: {
            commentId: threadRootCommentId,
            notificationsMuted: null,
            receiveNotifications: true,
          },
        },
      } satisfies Prisma.TeamMemberWhereInput)
    : undefined;

  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      team: { posts: { some: { comments: { some: { id: commentId } } } } },
      OR: legacyThreadFollow
        ? [{ notificationMode: "all" }, postFollow, legacyThreadFollow]
        : [{ notificationMode: "all" }, postFollow],
      AND: threadMute ? [postMute, threadMute] : [postMute],
    },
    select: { memberId: true },
  });

  return filterGenericPostRecipients({ actorId, excludedMemberIds, members });
});

interface ResolveNewPostRecipientsOptions extends GenericPostRecipientOptions {
  postId: string;
}

export const resolveNewPostRecipients = Effect.fn("NewPostNotification.resolveRecipients")(
  function* ({ actorId, excludedMemberIds, postId }: ResolveNewPostRecipientsOptions) {
    return yield* getCircleMembersToNotify({ actorId, excludedMemberIds, postId });
  },
);

interface ResolvePostReplyRecipientsOptions extends GenericPostRecipientOptions {
  replyId: string;
}

interface ResolvePostActivityRecipientsOptions extends ResolvePostReplyRecipientsOptions {
  repliesToId: string | null;
}

export const resolvePostActivityRecipients = Effect.fn(
  "PostActivityNotification.resolveRecipients",
)(function* ({
  actorId,
  excludedMemberIds,
  repliesToId,
  replyId,
}: ResolvePostActivityRecipientsOptions) {
  return yield* getPostMembersToNotify({
    actorId,
    commentId: replyId,
    excludedMemberIds,
    threadRootCommentId: repliesToId ?? undefined,
  });
});

export const resolvePostReplyRecipients = Effect.fn("PostReplyNotification.resolveRecipients")(
  function* ({ actorId, excludedMemberIds, replyId }: ResolvePostReplyRecipientsOptions) {
    return yield* getPostMembersToNotify({
      actorId,
      commentId: replyId,
      excludedMemberIds,
    });
  },
);

interface ResolvePostSubReplyRecipientsOptions extends GenericPostRecipientOptions {
  repliesToId: string;
}

interface FilterPostDigestAlertRecipientsOptions {
  eventIds: readonly string[];
  memberIds: string[];
}

export const filterPostDigestAlertRecipients = Effect.fn(
  "PostNotification.filterDigestAlertRecipients",
)(function* ({ eventIds, memberIds }: FilterPostDigestAlertRecipientsOptions) {
  const db = yield* PrismaService;

  const event = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: { in: Array.fromIterable(eventIds) } },
    select: { post: { select: { teamId: true } } },
  });
  if (!event) return [];

  return yield* filterCircleNotificationAlertRecipients({
    memberIds,
    teamId: event.post.teamId,
  });
});

export const resolvePostSubReplyRecipients = Effect.fn(
  "PostSubReplyNotification.resolveRecipients",
)(function* ({ actorId, excludedMemberIds, repliesToId }: ResolvePostSubReplyRecipientsOptions) {
  return yield* getPostMembersToNotify({
    actorId,
    commentId: repliesToId,
    excludedMemberIds,
    threadRootCommentId: repliesToId,
  });
});
