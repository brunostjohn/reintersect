import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { getReplyPermalink } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { movedFromDmSignals } from "#activity/signals/conversationKinds";
import { createNotification } from "#lib/notifications/index";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { chatMessageBody } from "#notifications/circleChat/message";
import { withoutChatViewers } from "#notifications/circleChat/viewers";
import {
  activeUnmutedNotificationTeamMemberWhere,
  JOINED_TEAM_MEMBER_WHERE,
} from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

export const CONVERSATION_MOVED_FROM_DM_NOTIFICATION = "conversation-moved-from-dm";

const MOVED_TAGS = ["circles", "chat", "moved"];

const loadMove = Effect.fn("ConversationMovedFromDmNotification.loadMove")(function* (
  moveRequestId: string,
) {
  const db = yield* PrismaService;

  const request = yield* db.dmMoveRequest.findFirst({
    where: { id: moveRequestId, status: "approved" },
    select: {
      postId: true,
      teamId: true,
      title: true,
      requesterMemberId: true,
      partnerMemberId: true,
      team: { select: { slug: true, name: true, emoji: true } },
      requester: {
        select: {
          user: {
            select: { firstName: true, lastName: true, image: true, imageTransformedAt: true },
          },
        },
      },
    },
  });

  return Option.flatMap(Option.fromNullable(request), ({ postId, ...move }) =>
    Option.map(Option.fromNullable(postId), (movedPostId) => ({ ...move, postId: movedPostId })),
  );
});

const firstMovedMessage = Effect.fn("ConversationMovedFromDmNotification.firstMessage")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findFirst({
    where: { ...PUBLISHED_COMMENT, postId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, content: true },
  });

  return Option.fromNullable(message);
});

export const ConversationMovedFromDmNotification = createNotification({
  id: CONVERSATION_MOVED_FROM_DM_NOTIFICATION,
  activity: movedFromDmSignals,
  payload: Schema.Struct({
    moveRequestId: Schema.String,
    mentionedMemberIds: Schema.Array(Schema.String),
  }),
  membersToNotify: Effect.fn("ConversationMovedFromDmNotification.membersToNotify")(function* ({
    moveRequestId,
    mentionedMemberIds,
  }) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const move = yield* loadMove(moveRequestId);

    if (Option.isNone(move)) return [];

    const { teamId, requesterMemberId, partnerMemberId } = move.value;
    const members = yield* db.teamMember.findMany({
      where: {
        ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
        ...JOINED_TEAM_MEMBER_WHERE,
        teamId,
        memberId: { notIn: [requesterMemberId, partnerMemberId, ...mentionedMemberIds] },
      },
      select: { memberId: true },
    });

    return Array.map(members, ({ memberId }) => memberId);
  }),
  filterAlertRecipients: Effect.fn("ConversationMovedFromDmNotification.filterAlertRecipients")(
    function* (memberIds, { moveRequestId }) {
      const move = yield* loadMove(moveRequestId);

      return yield* Option.match(move, {
        onNone: () => Effect.succeed(memberIds),
        onSome: ({ teamId, postId }) =>
          withoutChatViewers({
            memberIds,
            scope: { streamTeamId: Option.some(teamId), panePostId: Option.some(postId) },
          }),
      });
    },
  ),
  create: Effect.fn("ConversationMovedFromDmNotification.create")(function* ({ moveRequestId }) {
    const { getFileIfKey } = yield* S3Service;

    const move = yield* loadMove(moveRequestId);
    if (Option.isNone(move)) return undefined;

    const { postId, teamId, title, team, requester, requesterMemberId } = move.value;
    const first = yield* firstMovedMessage(postId);
    if (Option.isNone(first)) return undefined;

    const body = yield* chatMessageBody(first.value.content as JSONContent);
    const circle = `${team.emoji}${team.name}`;

    return {
      tags: MOVED_TAGS,
      deleteKeys: [NotificationKeys.team(teamId), NotificationKeys.post(postId)],
      readKeys: [NotificationKeys.post(postId)],
      subject: Option.match(Option.fromNullable(requester.user.firstName), {
        onNone: () => m.circle_chat_notify_moved_subject_unattributed({ title, circle }),
        onSome: (name) => m.circle_chat_notify_moved_subject({ name, title, circle }),
      }),
      body: body.plain,
      richBody: body.rich,
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(requester.user) }),
      redirectUrl: getReplyPermalink({
        origin: appUrl,
        parentReplyId: null,
        postId,
        replyId: first.value.id,
        teamSlug: team.slug,
      }),
      data: {
        workflow: CONVERSATION_MOVED_FROM_DM_NOTIFICATION,
        circleId: teamId,
        postId,
        messageId: first.value.id,
        tags: MOVED_TAGS,
        actor: {
          id: requesterMemberId,
          firstName: requester.user.firstName,
          lastName: requester.user.lastName,
        },
      },
    };
  }),
});
