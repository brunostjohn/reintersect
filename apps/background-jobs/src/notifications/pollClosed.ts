import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Schema } from "effect";
import { pollClosedSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

export const PollClosedNotification = createNotification({
  id: "poll-closed",
  activity: pollClosedSignals,
  payload: Schema.Struct({ pollId: Schema.String, closureVersion: Schema.Int }),
  membersToNotify: Effect.fn("PollClosedNotification.membersToNotify")(function* ({
    pollId,
    closureVersion,
  }) {
    const db = yield* PrismaService;

    const poll = yield* db.poll.findFirst({
      where: { id: pollId, closureVersion, closedAt: { not: null } },
      select: {
        createdByMemberId: true,
        closedByMemberId: true,
        commentId: true,
        comment: { select: { repliesToId: true } },
        postId: true,
        post: { select: { teamId: true } },
        votes: { select: { memberId: true }, distinct: ["memberId"] },
      },
    });
    if (!poll) return [];

    const now = yield* Clock.currentTimeMillis;
    const members = yield* db.teamMember.findMany({
      where: {
        AND: [
          activeUnmutedNotificationTeamMemberWhere(new Date(now)),
          {
            teamId: poll.post.teamId,
            memberId: {
              in: Array.dedupe([
                poll.createdByMemberId,
                ...poll.votes.map(({ memberId }) => memberId),
              ]),
              ...(poll.closedByMemberId ? { not: poll.closedByMemberId } : {}),
            },
            NOT: {
              postSubscriptions: { some: { postId: poll.postId, notificationPreference: "muted" } },
            },
            ...(poll.commentId === null
              ? {}
              : {
                  NOT: {
                    OR: [
                      {
                        postSubscriptions: {
                          some: { postId: poll.postId, notificationPreference: "muted" },
                        },
                      },
                      {
                        teamMessageBoardPostCommentThreadSubscribers: {
                          some: {
                            commentId: poll.comment?.repliesToId ?? poll.commentId,
                            notificationsMuted: true,
                          },
                        },
                      },
                    ],
                  },
                }),
          },
        ],
      },
      select: { memberId: true },
    });

    return members.map(({ memberId }) => memberId);
  }),
  create: Effect.fn("PollClosedNotification.create")(function* ({ pollId, closureVersion }) {
    const db = yield* PrismaService;

    const poll = yield* db.poll.findFirst({
      where: { id: pollId, closureVersion, closedAt: { not: null } },
      include: { post: { include: { team: true } }, comment: { select: { repliesToId: true } } },
    });
    if (!poll) return;

    const { team } = poll.post;
    const permalink =
      poll.commentId === null
        ? getConversationPermalink({ origin: appUrl, postId: poll.postId, teamSlug: team.slug })
        : getReplyPermalink({
            origin: appUrl,
            postId: poll.postId,
            replyId: poll.commentId,
            parentReplyId: poll.comment?.repliesToId,
            teamSlug: team.slug,
          });
    const url = new URL(permalink);
    url.searchParams.set("poll", pollId);

    return {
      deduplicationKey: `poll-closed:${pollId}:${closureVersion}`,
      tags: ["circles", "posts", "polls"],
      deleteKeys: [
        NotificationKeys.team(team.id),
        NotificationKeys.post(poll.postId),
        NotificationKeys.poll(pollId),
        ...(poll.commentId === null ? [] : [NotificationKeys.reply(poll.commentId)]),
      ],
      readKeys: [NotificationKeys.post(poll.postId)],
      subject: m.editor_poll_notification_closed(),
      body: poll.question,
      data: {
        circleId: team.id,
        postId: poll.postId,
        replyId: poll.commentId,
        pollId,
        closureVersion,
        workflow: "poll-closed",
      },
      redirectUrl: url.toString(),
    };
  }),
});
