import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, pipe } from "effect";

interface GenericPostRecipientOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
}

interface FilterGenericPostRecipientsOptions extends GenericPostRecipientOptions {
  members: Array<{ memberId: string }>;
}

const ACTIVE_TEAM_MEMBER_WHERE = {
  disabled: false,
  member: {
    deactivated: false,
    user: {
      firstName: { not: null },
      lastName: { not: null },
    },
  },
} satisfies Prisma.TeamMemberWhereInput;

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
    Array.map(({ memberId }) => memberId),
    Array.filter((memberId) => !HashSet.has(allExcludedMemberIds, memberId)),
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

  const members = yield* db.teamMember.findMany({
    where: {
      ...ACTIVE_TEAM_MEMBER_WHERE,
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

  const notificationSources = [
    { notificationMode: "all" },
    {
      postSubscriptions: {
        some: {
          receiveNotifications: true,
          post: { comments: { some: { id: commentId } } },
        },
      },
    },
  ] satisfies Prisma.TeamMemberWhereInput[];
  const threadNotificationSources = threadRootCommentId
    ? [
        ...notificationSources,
        {
          teamMessageBoardPostCommentThreadSubscribers: {
            some: { commentId: threadRootCommentId, receiveNotifications: true },
          },
        },
      ]
    : notificationSources;

  const members = yield* db.teamMember.findMany({
    where: {
      ...ACTIVE_TEAM_MEMBER_WHERE,
      team: { posts: { some: { comments: { some: { id: commentId } } } } },
      OR: threadNotificationSources,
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
