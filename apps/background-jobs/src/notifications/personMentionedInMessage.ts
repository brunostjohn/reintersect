import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { PersonMentionedInMessagePayload } from "@/exports/mentionNotifications";
import { createNotification } from "@/lib/notifications";
import { loadMentionPeople } from "@/notifications/personMentioned.shared";
import { summarizePersonMention } from "@/notifications/personMentioned.utils";
import { NotificationKeys } from "@/notifications/utils";

interface ResolveMessageMentionRecipientsOptions {
  messageId: string;
  mentionedMemberId: string;
  actorId?: string;
}

export const resolveMessageMentionRecipients = Effect.fn(
  "PersonMentionedInMessageNotification.resolveRecipients",
)(function* ({ messageId, mentionedMemberId, actorId }: ResolveMessageMentionRecipientsOptions) {
  if (mentionedMemberId === actorId) return [];
  const db = yield* PrismaService;
  const message = yield* db.memberChatMessage.findFirst({
    where: {
      id: messageId,
      fromMemberId: actorId,
      toMemberId: mentionedMemberId,
      toMember: { deactivated: false },
    },
    select: { toMemberId: true },
  });
  return message ? [message.toMemberId] : [];
});

export const PersonMentionedInMessageNotification = createNotification({
  id: "person-mentioned-in-message",
  payload: PersonMentionedInMessagePayload,
  membersToNotify: Effect.fn("PersonMentionedInMessageNotification.membersToNotify")(function* (
    payload,
    { actorId },
  ) {
    return yield* resolveMessageMentionRecipients({ ...payload, actorId });
  }),
  create: Effect.fn("PersonMentionedInMessageNotification.create")(function* (
    { messageId, mentionedMemberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;
    const { actor, recipient } = yield* loadMentionPeople({ actorId, mentionedMemberId });
    const message = yield* db.memberChatMessage.findFirstOrThrow({
      where: {
        id: messageId,
        fromMemberId: actorId,
        toMemberId: mentionedMemberId,
        toMember: { deactivated: false },
      },
      select: { content: true },
    });
    const body = yield* summarizePersonMention({
      actor,
      recipient,
      sourceContent: message.content as JSONContent,
      sourceType: "message",
    });
    return {
      tags: ["messages", "mentions"],
      deleteKeys: [],
      readKeys: [NotificationKeys.conversation(actor.id)],
      subject: `${actor.user.firstName} mentioned you in a direct message.`,
      body,
      avatar: yield* getFileIfKey({ key: actor.user.image }),
      data: {
        messageId,
        workflow: "person-mentioned",
        tags: ["messages", "mentions"],
      },
      redirectUrl: `${appUrl}/people/${actor.id}`,
    };
  }),
});
