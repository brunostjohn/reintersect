import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl, profileName, userDisplayName } from "@reintersect/effect/utils";
import { Effect, Array as EffectArray, Match, Option, pipe } from "effect";
import { commentMentionSignals } from "#activity/signals/messageKinds";
import { PersonMentionedInCommentPayload } from "#exports/mentionNotifications";
import { createNotification } from "#lib/notifications/index";
import { conversationTitleParts } from "#lib/notifications/notificationText";
import { createChatMentionNotification } from "#notifications/circleChat/messageMention";
import { memberReadPastMessage } from "#notifications/circleChat/readWatermark";
import { settleSeenChatMessageNotifications } from "#notifications/circleChat/seen";
import { withoutChatMessageViewers } from "#notifications/circleChat/viewers";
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
  const comment = {
    id: commentId,
    authorId: actorId,
    OR: [{ triggeredByMemberId: null }, { triggeredByMemberId: { not: mentionedMemberId } }],
  };
  const activeMemberOf = (team: Prisma.TeamWhereInput) =>
    db.teamMember
      .findFirst({
        where: { ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE, memberId: mentionedMemberId, team },
        select: { memberId: true },
      })
      .pipe(Effect.map(Option.fromNullable));

  const teamMember = yield* activeMemberOf({
    posts: { some: { comments: { some: comment } } },
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => activeMemberOf({ comments: { some: { ...comment, postId: null } } }),
        onSome: Effect.succeedSome,
      }),
    ),
  );
  if (Option.isNone(teamMember)) return [];

  const readPast = yield* memberReadPastMessage({
    messageId: commentId,
    memberId: mentionedMemberId,
  });

  return readPast ? [] : [mentionedMemberId];
});

const commentCircleId = Effect.fn("PersonMentionedInCommentNotification.circleId")(function* (
  commentId: string,
  actorId: string | undefined,
) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
    where: { id: commentId, authorId: actorId },
    select: { teamId: true, post: { select: { teamId: true } } },
  });

  return yield* Option.orElse(Option.fromNullable(comment.post?.teamId), () =>
    Option.fromNullable(comment.teamId),
  );
});

export const PersonMentionedInCommentNotification = createNotification({
  id: "person-mentioned-in-comment",
  activity: commentMentionSignals,
  payload: PersonMentionedInCommentPayload,
  membersToNotify: Effect.fn("PersonMentionedInCommentNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolveCommentMentionRecipients({ ...payload, actorId });
  }),
  filterAlertRecipients: Effect.fn("PersonMentionedInCommentNotification.filterAlertRecipients")(
    function* (memberIds, { commentId }, { actorId }) {
      const teamId = yield* commentCircleId(commentId, actorId);
      const eligible = yield* filterCircleNotificationAlertRecipients({ memberIds, teamId });

      return yield* withoutChatMessageViewers({ memberIds: eligible, messageId: commentId });
    },
  ),
  create: Effect.fn("PersonMentionedInCommentNotification.create")(function* (
    { commentId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findFirst({
      where: { comments: { some: { id: commentId, authorId: actorId } } },
      include: {
        team: true,
        comments: {
          where: { id: commentId },
          select: {
            content: true,
            repliesToId: true,
            streamEntry: { select: { id: true } },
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
    if (post === null) {
      return yield* createChatMentionNotification({ commentId, mentionedMemberId, actorId });
    }

    const [comment] = post.comments;
    if (!comment) return yield* Effect.dieMessage(`Comment ${commentId} was not loaded`);
    const { author, recipient } = yield* loadMentionPeople({
      author: comment.author,
      mentionedMemberId,
    });
    const asker = Option.fromNullable(comment.triggeredByMember);
    const title = yield* conversationTitleParts(post);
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
      postTitle: title.plain,
      team: post.team,
    });
    const subject = yield* personMentionSubject(
      Match.value(author.kind).pipe(
        Match.when("agent", () => `${author.firstName} mentioned you in`),
        Match.orElse(() => `${author.firstName} mentioned you in a reply to`),
      ),
      title.part,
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
      readKeys: [
        NotificationKeys.post(post.id),
        ...Option.toArray(
          Option.map(Option.fromNullable(comment.streamEntry), () =>
            NotificationKeys.chatMessage(commentId),
          ),
        ),
      ],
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
    yield* settleSeenChatMessageNotifications({ rows, messageId: commentId }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Couldn't settle a mention its reader had already seen", {
          cause,
          commentId,
        }),
      ),
    );
    yield* scheduleReplyRelevance({
      notificationIds: EffectArray.map(rows, ({ id }) => id),
      replyIds: [commentId],
    });
  }),
});
