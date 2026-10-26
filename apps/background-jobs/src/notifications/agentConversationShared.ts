import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { conversationSharedSignals } from "#activity/signals/agentNotices";
import { createNotification } from "#lib/notifications/index";
import { readMutedMemberIds } from "#notifications/agentAttention";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

export const AgentConversationSharedNotification = createNotification({
  id: "agent-conversation-shared",
  activity: conversationSharedSignals,
  payload: Schema.Struct({
    conversationId: Schema.String,
    memberId: Schema.String,
  }),
  membersToNotify: Effect.fn("AgentConversationSharedNotification.membersToNotify")(function* (
    { conversationId, memberId },
    { actorId },
  ) {
    if (memberId === actorId) return [];

    const db = yield* PrismaService;
    const grant = yield* db.sharedMemberToMemberAgentConversation.findUnique({
      where: {
        memberId_conversationId: { memberId, conversationId },
        member: { deactivated: false },
        conversation: { deletedAt: null },
      },
      select: { memberId: true },
    });

    if (!grant) return [];

    const muted = yield* readMutedMemberIds(conversationId, [memberId]);

    return muted.has(memberId) ? [] : [memberId];
  }),

  create: Effect.fn("AgentConversationSharedNotification.create")(function* (
    { conversationId, memberId },
    { actorId },
  ) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    const sharedBy = yield* db.member.findUniqueOrThrow({
      where: { id: actorId },
      include: { user: true },
    });

    return {
      tags: ["agents"],
      deleteKeys: [NotificationKeys.agentConversationShare(conversationId, memberId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject: `${sharedBy.user.firstName} shared an agent conversation with you.`,
      body: conversation.title ?? "Open the conversation to take a look.",
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(sharedBy.user) }),
      data: {
        conversationId,
        workflow: "agent-conversation-shared",
        tags: ["agents"],
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
