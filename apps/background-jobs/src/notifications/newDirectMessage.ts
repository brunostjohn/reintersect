import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { messageViewingRedisKey, REALTIME_ACTIVITY_VIEWING_TTL } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import {
  inline,
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
} from "#lib/notifications/notificationText";
import { readLivePresenceInstances } from "#lib/notifications/redis";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

const isRecipientViewingConversation = Effect.fn(
  "NewDirectMessageNotification.isRecipientViewingConversation",
)(function* (senderId: string, recipientId: string) {
  const instances = yield* readLivePresenceInstances(
    messageViewingRedisKey(senderId, recipientId),
    REALTIME_ACTIVITY_VIEWING_TTL,
  );

  return instances.some((instance) => instance.split(":", 1)[0] === recipientId);
});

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

    return message && message.toMemberId !== actorId ? [message.toMemberId] : [];
  }),
  filterAlertRecipients: Effect.fn("NewDirectMessageNotification.filterAlertRecipients")(function* (
    memberIds,
    _payload,
    { actorId },
  ) {
    const db = yield* PrismaService;

    const [recipientId] = memberIds;
    if (!(actorId && recipientId)) return [];

    const conversation = yield* db.memberChatConversation.findUnique({
      where: { fromMemberId_toMemberId: { fromMemberId: actorId, toMemberId: recipientId } },
      select: { notificationsMutedAt: true },
    });
    if (conversation?.notificationsMutedAt) return [];

    const isViewing = yield* isRecipientViewingConversation(actorId, recipientId).pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Failed to check direct-message viewing presence", {
          cause,
          recipientId,
        }).pipe(Effect.as(false)),
      ),
    );
    return isViewing ? [] : [recipientId];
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
