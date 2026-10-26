import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { messageViewingRedisKey, REALTIME_ACTIVITY_VIEWING_TTL } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Schema } from "effect";
import { newDirectMessageSignals } from "#activity/signals/directMessages";
import { createNotification } from "#lib/notifications/index";
import { activeNotificationMuteWhere } from "#lib/notifications/notificationMute";
import {
  inline,
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
} from "#lib/notifications/notificationText";
import { readLivePresenceInstances } from "#lib/notifications/redis";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

export const isRecipientViewingConversation = Effect.fn(
  "NewDirectMessageNotification.isRecipientViewingConversation",
)(function* (senderId: string, recipientId: string) {
  const instances = yield* readLivePresenceInstances(
    messageViewingRedisKey(senderId, recipientId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  );

  return instances.some((instance) => instance.split(":", 1)[0] === recipientId);
});

const recipientIsViewing = (senderId: string, recipientId: string) =>
  isRecipientViewingConversation(senderId, recipientId).pipe(
    Effect.catchTag("RedisError", (cause) =>
      Effect.logWarning("Failed to check direct-message viewing presence", {
        cause,
        recipientId,
      }).pipe(Effect.as(false)),
    ),
  );

const docContainsNodeType = (node: JSONContent, type: string): boolean =>
  node.type === type || (node.content ?? []).some((child) => docContainsNodeType(child, type));

export const directMessagePushBody = (text: string, content: JSONContent): string => {
  const trimmed = text.trim();
  if (trimmed.length > 0) return trimmed;
  return docContainsNodeType(content, "image")
    ? m.notifications_push_sent_image()
    : m.notifications_push_sent_attachment();
};

export const NewDirectMessageNotification = createNotification({
  id: "new-direct-message",
  activity: newDirectMessageSignals,
  ephemeral: true,
  payload: Schema.Struct({
    messageId: Schema.String,
  }),
  membersToNotify: Effect.fn("NewDirectMessageNotification.membersToNotify")(function* (
    { messageId },
    { actorId },
  ) {
    if (!actorId) return [];

    const db = yield* PrismaService;
    const message = yield* db.memberChatMessage.findFirst({
      where: {
        id: messageId,
        fromMemberId: actorId,
        toMember: { deactivated: false },
      },
      select: { toMemberId: true },
    });

    if (!message || message.toMemberId === actorId) return [];

    const viewing = yield* recipientIsViewing(actorId, message.toMemberId);

    return viewing ? [] : [message.toMemberId];
  }),
  filterAlertRecipients: Effect.fn("NewDirectMessageNotification.filterAlertRecipients")(function* (
    memberIds,
    _payload,
    { actorId },
  ) {
    const db = yield* PrismaService;

    const [recipientId] = memberIds;
    if (!(actorId && recipientId)) return [];

    const now = yield* Clock.currentTimeMillis;
    const mutedConversation = yield* db.memberChatConversation.findFirst({
      where: {
        fromMemberId: actorId,
        toMemberId: recipientId,
        ...activeNotificationMuteWhere(new Date(now)),
      },
      select: { id: true },
    });
    if (mutedConversation) return [];

    const viewing = yield* recipientIsViewing(actorId, recipientId);

    return viewing ? [] : [recipientId];
  }),
  create: Effect.fn("NewDirectMessageNotification.create")(function* ({ messageId }, { actorId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const message = yield* db.memberChatMessage.findFirstOrThrow({
      where: {
        id: messageId,
        fromMemberId: actorId,
        toMember: { deactivated: false },
      },
      select: {
        content: true,
        fromMember: {
          select: {
            id: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
                image: true,
                imageTransformedAt: true,
              },
            },
          },
        },
      },
    });
    const tags = ["messages"];
    const body = yield* notificationText([inline(message.content)], {
      type: "comments",
      maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH,
    });
    const content = message.content as JSONContent;

    return {
      ephemeralId: messageId,
      tags,
      deleteKeys: [],
      readKeys: [NotificationKeys.conversation(message.fromMember.id)],
      subject: `${message.fromMember.user.firstName} sent you a direct message.`,
      body: directMessagePushBody(body.plain, content),
      richBody: body.rich,
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(message.fromMember.user) }),
      data: {
        messageId,
        workflow: "new-direct-message",
        tags,
        actor: {
          id: message.fromMember.id,
          firstName: message.fromMember.user.firstName,
          lastName: message.fromMember.user.lastName,
        },
      },
      redirectUrl: `${appUrl}/people/${message.fromMember.id}`,
    };
  }),
});
