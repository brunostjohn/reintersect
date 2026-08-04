import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, pipe } from "effect";

interface FilterGenericRecipientsOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
  memberIds: string[];
}

const filterGenericRecipients = ({
  actorId,
  excludedMemberIds,
  memberIds,
}: FilterGenericRecipientsOptions) => {
  const excludedMemberIdSet = HashSet.fromIterable(excludedMemberIds);
  const allExcludedMemberIds = actorId
    ? HashSet.add(excludedMemberIdSet, actorId)
    : excludedMemberIdSet;

  return pipe(
    memberIds,
    Array.filter((memberId) => !HashSet.has(allExcludedMemberIds, memberId)),
  );
};

interface ResolveNewPostRecipientsOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
  postId: string;
}

export const resolveNewPostRecipients = Effect.fn("NewPostNotification.resolveRecipients")(
  function* ({ actorId, excludedMemberIds, postId }: ResolveNewPostRecipientsOptions) {
    const db = yield* PrismaService;

    const members = yield* db.teamMember.findMany({
      where: {
        subscribed: true,
        disabled: false,
        member: { deactivated: false },
        team: { posts: { some: { id: postId } } },
      },
      select: { memberId: true },
    });

    return filterGenericRecipients({
      actorId,
      excludedMemberIds,
      memberIds: pipe(
        members,
        Array.map(({ memberId }) => memberId),
      ),
    });
  },
);

interface ResolvePostReplyRecipientsOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
  replyId: string;
}

export const resolvePostReplyRecipients = Effect.fn("PostReplyNotification.resolveRecipients")(
  function* ({ actorId, excludedMemberIds, replyId }: ResolvePostReplyRecipientsOptions) {
    const db = yield* PrismaService;

    const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
      where: {
        post: { comments: { some: { id: replyId } } },
        receiveNotifications: true,
        teamMember: {
          member: { deactivated: false },
          disabled: false,
        },
      },
      select: { teamMember: { select: { memberId: true } } },
    });

    return filterGenericRecipients({
      actorId,
      excludedMemberIds,
      memberIds: pipe(
        subscribers,
        Array.map(({ teamMember: { memberId } }) => memberId),
      ),
    });
  },
);

interface ResolvePostSubReplyRecipientsOptions {
  actorId: string | undefined;
  excludedMemberIds: readonly string[];
  repliesToId: string;
}

export const resolvePostSubReplyRecipients = Effect.fn(
  "PostSubReplyNotification.resolveRecipients",
)(function* ({ actorId, excludedMemberIds, repliesToId }: ResolvePostSubReplyRecipientsOptions) {
  const db = yield* PrismaService;

  const subscribers = yield* db.teamMessageBoardPostCommentThreadSubscriber.findMany({
    where: {
      commentId: repliesToId,
      receiveNotifications: true,
      teamMember: {
        member: { deactivated: false },
        disabled: false,
      },
    },
    select: { teamMember: { select: { memberId: true } } },
  });

  return filterGenericRecipients({
    actorId,
    excludedMemberIds,
    memberIds: pipe(
      subscribers,
      Array.map(({ teamMember: { memberId } }) => memberId),
    ),
  });
});

export const isActivePostSubReplyDigestRecipient = Effect.fn(
  "PostSubReplyNotification.isActiveDigestRecipient",
)(function* (memberId: string, repliesToId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId, deactivated: false },
  });
  if (!member) return false;

  const comment = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: repliesToId },
    select: { post: { select: { teamId: true } } },
  });
  if (!comment) return false;

  const teamMember = yield* db.teamMember.findFirst({
    where: {
      teamId: comment.post.teamId,
      memberId,
      disabled: false,
    },
  });
  return !!teamMember;
});
