import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getConversationPermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, pipe, Schema } from "effect";
import { waitingOnYouSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { chatMessageBody } from "#notifications/circleChat/message";
import { isActiveCircleMember } from "#notifications/circleChat/recipients";
import { chatMessageViewScope, withoutChatViewers } from "#notifications/circleChat/viewers";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import { loadMentionPeople, pushActorOf } from "#notifications/personMentioned.shared";
import { NotificationKeys } from "#notifications/utils";

export const WAITING_ON_YOU_NOTIFICATION = "conversation-waiting-on-you";

const WAITING_ON_YOU_TAGS = ["circles", "chat", "waiting"];

const loadEvidence = Effect.fn("ConversationWaitingOnYouNotification.loadEvidence")(function* (
  whyMessageId: string | null,
) {
  const db = yield* PrismaService;

  return yield* Effect.transposeMapOption(Option.fromNullable(whyMessageId), (id) =>
    db.teamMessageBoardPostComment
      .findUnique({
        where: { id, ...PUBLISHED_COMMENT },
        select: {
          id: true,
          content: true,
          postId: true,
          repliesToId: true,
          author: { select: ACTOR_IDENTITY_SELECT },
        },
      })
      .pipe(Effect.map(Option.fromNullable)),
  ).pipe(Effect.map(Option.flatten));
});

export const ConversationWaitingOnYouNotification = createNotification({
  id: WAITING_ON_YOU_NOTIFICATION,
  activity: waitingOnYouSignals,
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    memberId: Schema.String,
    changeId: Schema.String,
    whyMessageId: Schema.NullOr(Schema.String),
  }),
  membersToNotify: Effect.fn("ConversationWaitingOnYouNotification.membersToNotify")(function* ({
    teamId,
    postId,
    memberId,
  }) {
    const db = yield* PrismaService;

    const waiting = yield* db.conversationMember.findFirst({
      where: { teamId, postId, memberId, waitingOn: true },
      select: { id: true },
    });

    if (waiting === null) return [];

    const active = yield* isActiveCircleMember({ teamId, memberId });

    if (!active) return [];

    const alreadyTold = yield* db.notification.findFirst({
      where: {
        memberId,
        notificationType: WAITING_ON_YOU_NOTIFICATION,
        deleteKeys: { has: NotificationKeys.post(postId) },
      },
      select: { id: true },
    });

    return alreadyTold === null ? [memberId] : [];
  }),
  filterAlertRecipients: Effect.fn("ConversationWaitingOnYouNotification.filterAlertRecipients")(
    function* (memberIds, { teamId, postId, whyMessageId }) {
      const eligible = yield* filterCircleNotificationAlertRecipients({ memberIds, teamId });
      const evidence = yield* Effect.transposeMapOption(
        Option.fromNullable(whyMessageId),
        chatMessageViewScope,
      );

      return yield* withoutChatViewers({
        memberIds: eligible,
        scope: {
          streamTeamId: Option.flatMap(evidence, ({ streamTeamId }) => streamTeamId),
          panePostId: Option.some(postId),
        },
      });
    },
  ),
  create: Effect.fn("ConversationWaitingOnYouNotification.create")(function* ({
    teamId,
    postId,
    memberId,
    whyMessageId,
  }) {
    const db = yield* PrismaService;

    const card = yield* db.conversationCard.findFirstOrThrow({
      where: { id: postId, teamId },
      select: {
        titleText: true,
        waitingWhy: true,
        whereStands: true,
        lineShown: true,
        team: { select: { id: true, slug: true } },
      },
    });
    const evidence = yield* loadEvidence(whyMessageId);
    const people = yield* Effect.transposeMapOption(evidence, ({ author }) =>
      loadMentionPeople({ author, mentionedMemberId: memberId }),
    );
    const evidenceBody = yield* Effect.transposeMapOption(evidence, ({ content }) =>
      chatMessageBody(content as JSONContent),
    );
    const filedEvidence = Option.filter(evidence, (message) => message.postId === postId);

    return {
      tags: WAITING_ON_YOU_TAGS,
      deleteKeys: [
        NotificationKeys.team(card.team.id),
        NotificationKeys.post(postId),
        ...Option.toArray(Option.map(evidence, ({ id }) => NotificationKeys.reply(id))),
      ],
      readKeys: [NotificationKeys.post(postId)],
      subject: Option.match(people, {
        onNone: () => m.circle_chat_notify_waiting_subject_unattributed({ title: card.titleText }),
        onSome: ({ author }) =>
          m.circle_chat_notify_waiting_subject({ name: author.firstName, title: card.titleText }),
      }),
      body: Option.match(evidenceBody, {
        onNone: () => card.waitingWhy ?? (card.lineShown ? card.whereStands : null) ?? "",
        onSome: ({ plain }) => plain,
      }),
      richBody: Option.getOrUndefined(
        Option.flatMap(evidenceBody, ({ rich }) => Option.fromNullable(rich)),
      ),
      avatar: Option.getOrUndefined(
        Option.flatMap(people, ({ author }) => Option.fromNullable(author.avatar)),
      ),
      redirectUrl: Option.match(filedEvidence, {
        onNone: () =>
          getConversationPermalink({ origin: appUrl, postId, teamSlug: card.team.slug }),
        onSome: (message) =>
          getReplyPermalink({
            origin: appUrl,
            parentReplyId: message.repliesToId,
            postId,
            replyId: message.id,
            teamSlug: card.team.slug,
          }),
      }),
      data: {
        workflow: WAITING_ON_YOU_NOTIFICATION,
        circleId: card.team.id,
        postId,
        evidenceMessageId: Option.getOrNull(Option.map(evidence, ({ id }) => id)),
        tags: WAITING_ON_YOU_TAGS,
        actor: pipe(
          evidence,
          Option.flatMap(({ author }) => Option.fromNullable(pushActorOf(author))),
          Option.getOrUndefined,
        ),
      },
    };
  }),
});
