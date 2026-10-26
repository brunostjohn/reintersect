import { isStrongAgreement } from "@reintersect/chat-structuring/status";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Schema } from "effect";
import { agreedSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import {
  ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
  filterCircleNotificationAlertRecipients,
} from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

export const AGREED_NOTIFICATION = "conversation-agreed";

const AGREED_TAGS = ["circles", "chat", "agreed"];

export const ConversationAgreedNotification = createNotification({
  id: AGREED_NOTIFICATION,
  activity: agreedSignals,
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    changeId: Schema.String,
  }),
  membersToNotify: Effect.fn("ConversationAgreedNotification.membersToNotify")(function* ({
    teamId,
    postId,
  }) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const card = yield* db.conversationCard.findFirst({
      where: { id: postId, teamId, phase: "agreed" },
      select: { agreedAt: true, agreedProposalScore: true },
    });
    if (card === null) return [];

    const strong = isStrongAgreement({
      score: card.agreedProposalScore,
      agreedAt: card.agreedAt?.getTime() ?? null,
      now,
    });
    if (!strong) return [];

    const participants = yield* db.conversationMember.findMany({
      where: {
        postId,
        participant: true,
        member: { teamMember: { some: { ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE, teamId } } },
      },
      select: { memberId: true },
    });
    const memberIds = Array.map(participants, ({ memberId }) => memberId);
    const dismissed = yield* db.memberConversationNudgeDismissal.findMany({
      where: { postId, nudge: "agreed", memberId: { in: memberIds } },
      select: { memberId: true },
    });
    const told = yield* db.notification.findMany({
      where: {
        memberId: { in: memberIds },
        notificationType: AGREED_NOTIFICATION,
        deleteKeys: { has: NotificationKeys.post(postId) },
      },
      select: { memberId: true },
    });
    const excluded = Array.map([...dismissed, ...told], ({ memberId }) => memberId);

    return Array.difference(memberIds, excluded);
  }),
  filterAlertRecipients: (memberIds, { teamId }) =>
    filterCircleNotificationAlertRecipients({ memberIds, teamId }),
  create: Effect.fn("ConversationAgreedNotification.create")(function* ({ teamId, postId }) {
    const db = yield* PrismaService;

    const card = yield* db.conversationCard.findFirstOrThrow({
      where: { id: postId, teamId },
      select: {
        titleText: true,
        agreedStatement: true,
        agreedMessageId: true,
        team: { select: { id: true, slug: true } },
      },
    });

    return {
      tags: AGREED_TAGS,
      deleteKeys: [NotificationKeys.team(card.team.id), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      subject: m.activity_notify_agreed_subject({ title: card.titleText }),
      body: card.agreedStatement ?? m.activity_notify_agreed_body(),
      redirectUrl: getConversationPermalink({ origin: appUrl, postId, teamSlug: card.team.slug }),
      data: {
        workflow: AGREED_NOTIFICATION,
        circleId: card.team.id,
        postId,
        agreedMessageId: card.agreedMessageId,
        tags: AGREED_TAGS,
      },
    };
  }),
});
