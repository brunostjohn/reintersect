import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl, profileName, userDisplayName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Array as EffectArray, Match, Option, pipe } from "effect";
import { PersonMentionedInCommentPayload } from "#exports/mentionNotifications";
import { createNotification } from "#lib/notifications/index";
import {
  ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
  filterCircleNotificationAlertRecipients,
} from "#notifications/notificationRecipientEligibility";
import {
  loadMentionPeople,
  personMentionSubject,
  pushActorOf,
} from "#notifications/personMentioned.shared";
import { summarizePersonMention } from "#notifications/personMentioned.utils";
import { scheduleReplyRelevance } from "#notifications/relevance";
import { NotificationKeys } from "#notifications/utils";

interface ResolveCommentMentionRecipientsOptions {
  commentId: string;
  mentionedMemberId: string;
  actorId?: string;
}

export const resolveCommentMentionRecipients = Effect.fn(
  "PersonMentionedInCommentNotification.resolveRecipients",
)(function* ({ commentId, mentionedMemberId, actorId }: ResolveCommentMentionRecipientsOptions) {
  if (mentionedMemberId === actorId) return [];
  const db = yield* PrismaService;
  const teamMember = yield* db.teamMember.findFirst({
    where: {
      ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
      memberId: mentionedMemberId,
      team: {
        posts: {
          some: {
            comments: {
              some: {
                id: commentId,
                authorId: actorId,
                OR: [
                  { triggeredByMemberId: null },
                  { triggeredByMemberId: { not: mentionedMemberId } },
                ],
              },
            },
          },
        },
      },
    },
    select: { memberId: true },
  });
  return teamMember ? [mentionedMemberId] : [];
});

export const PersonMentionedInCommentNotification = createNotification({
  id: "person-mentioned-in-comment",
  payload: PersonMentionedInCommentPayload,
  membersToNotify: Effect.fn("PersonMentionedInCommentNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolveCommentMentionRecipients({ ...payload, actorId });
  }),
  filterAlertRecipients: Effect.fn("PersonMentionedInCommentNotification.filterAlertRecipients")(
    function* (memberIds, { commentId }, { actorId }) {
      const db = yield* PrismaService;

      const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
        where: { comments: { some: { id: commentId, authorId: actorId } } },
        select: { teamId: true },
      });

      return yield* filterCircleNotificationAlertRecipients({ memberIds, teamId: post.teamId });
    },
  ),
  create: Effect.fn("PersonMentionedInCommentNotification.create")(function* (
    { commentId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
      where: { comments: { some: { id: commentId, authorId: actorId } } },
      include: {
        team: true,
        comments: {
          where: { id: commentId },
          select: {
            content: true,
            repliesToId: true,
            author: { select: ACTOR_IDENTITY_SELECT },
            triggeredByMember: {
              select: {
                userId: true,
                user: { select: { firstName: true, lastName: true, name: true } },
              },
            },
          },
        },
      },
    });
    const [comment] = post.comments;
    if (!comment) return yield* Effect.dieMessage(`Comment ${commentId} was not loaded`);
    const { author, recipient } = yield* loadMentionPeople({
      author: comment.author,
      mentionedMemberId,
    });
    const asker = Option.fromNullable(comment.triggeredByMember);
    const postTitle = yield* convertToPlainText("title", post.title);
    const summary = yield* summarizePersonMention({
      authorName: author.fullName,
      distinctId: pipe(
        Option.firstSomeOf([author.userId, Option.map(asker, ({ userId }) => userId)]),
        Option.getOrElse(() => recipient.userId),
      ),
      organizationId: post.team.orgId,
      recipient,
      sourceContent: comment.content,
      sourceType: "comment",
      postId: post.id,
      postTitle,
      team: post.team,
    });
    const subject = yield* personMentionSubject(
      Match.value(author.kind).pipe(
        Match.when("agent", () => `${author.firstName} mentioned you in`),
        Match.orElse(() => `${author.firstName} mentioned you in a reply to`),
      ),
      post.title,
    );
    const tags = ["circles", "posts", "mentions"];
    const redirectUrl = getReplyPermalink({
      origin: appUrl,
      parentReplyId: comment.repliesToId,
      postId: post.id,
      replyId: commentId,
      teamSlug: post.team.slug,
    });
    return {
      tags,
      deleteKeys: [
        NotificationKeys.team(post.team.id),
        NotificationKeys.post(post.id),
        NotificationKeys.reply(commentId),
      ],
      readKeys: [NotificationKeys.post(post.id)],
      subject: subject.plain,
      richSubject: subject.rich,
      body: Option.match(asker, {
        onNone: () => summary,
        onSome: ({ user }) =>
          `${summary} Asked by ${profileName({ firstName: user.firstName }, userDisplayName(user))}.`,
      }),
      avatar: author.avatar,
      data: {
        circleId: post.team.id,
        postId: post.id,
        replyId: commentId,
        workflow: "person-mentioned",
        tags,
        actor: pushActorOf(comment.author),
      },
      redirectUrl,
    };
  }),

  afterCreate: Effect.fn("PersonMentionedInCommentNotification.afterCreate")(function* (
    rows,
    { commentId },
  ) {
    yield* scheduleReplyRelevance({
      notificationIds: EffectArray.map(rows, ({ id }) => id),
      replyIds: [commentId],
    });
  }),
});
