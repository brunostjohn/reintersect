import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Array as EffectArray } from "effect";
import { PersonMentionedInPostPayload } from "#exports/mentionNotifications";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import {
  ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
  filterCircleNotificationAlertRecipients,
} from "#notifications/notificationRecipientEligibility";
import { loadMentionPeople, personMentionSubject } from "#notifications/personMentioned.shared";
import { summarizePersonMention } from "#notifications/personMentioned.utils";
import { scheduleNotificationRelevance } from "#notifications/relevance";
import { NotificationKeys } from "#notifications/utils";

interface ResolvePostMentionRecipientsOptions {
  postId: string;
  mentionedMemberId: string;
  actorId?: string;
}

export const resolvePostMentionRecipients = Effect.fn(
  "PersonMentionedInPostNotification.resolveRecipients",
)(function* ({ postId, mentionedMemberId, actorId }: ResolvePostMentionRecipientsOptions) {
  if (mentionedMemberId === actorId) return [];
  const db = yield* PrismaService;
  const teamMember = yield* db.teamMember.findFirst({
    where: {
      ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
      memberId: mentionedMemberId,
      team: { posts: { some: { id: postId, authorId: actorId } } },
    },
    select: { memberId: true },
  });
  return teamMember ? [mentionedMemberId] : [];
});

export const PersonMentionedInPostNotification = createNotification({
  id: "person-mentioned-in-post",
  payload: PersonMentionedInPostPayload,
  membersToNotify: Effect.fn("PersonMentionedInPostNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolvePostMentionRecipients({ ...payload, actorId });
  }),
  filterAlertRecipients: Effect.fn("PersonMentionedInPostNotification.filterAlertRecipients")(
    function* (memberIds, { postId }, { actorId }) {
      const db = yield* PrismaService;

      const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
        where: { id: postId, authorId: actorId },
        select: { teamId: true },
      });

      return yield* filterCircleNotificationAlertRecipients({ memberIds, teamId: post.teamId });
    },
  ),
  create: Effect.fn("PersonMentionedInPostNotification.create")(function* (
    { postId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const { actor, recipient } = yield* loadMentionPeople({ actorId, mentionedMemberId });
    const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
      where: { id: postId, authorId: actorId },
      include: { team: true },
    });
    const postTitle = yield* convertToPlainText("title", post.title);
    const body = yield* summarizePersonMention({
      actor,
      recipient,
      sourceContent: post.content,
      sourceType: "post",
      postId: post.id,
      postTitle,
      team: post.team,
    });
    const subject = yield* personMentionSubject(
      `${actor.user.firstName} mentioned you in`,
      post.title,
    );
    const tags = ["circles", "posts", "mentions"];
    return {
      tags,
      deleteKeys: [NotificationKeys.team(post.team.id), NotificationKeys.post(post.id)],
      readKeys: [NotificationKeys.post(post.id)],
      subject: subject.plain,
      richSubject: subject.rich,
      body,
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(actor.user) }),
      data: {
        circleId: post.team.id,
        postId: post.id,
        workflow: "person-mentioned",
        tags,
      },
      redirectUrl: getConversationPermalink({
        origin: appUrl,
        postId: post.id,
        teamSlug: post.team.slug,
      }),
    };
  }),

  afterCreate: Effect.fn("PersonMentionedInPostNotification.afterCreate")(function* (
    rows,
    { postId },
  ) {
    yield* scheduleNotificationRelevance({
      notificationIds: EffectArray.map(rows, ({ id }) => id),
      postId,
      replyIds: [],
    });
  }),
});
