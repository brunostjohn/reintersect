import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { agentNoticeSignals, loadAgentChat } from "./agentChat";

export const conversationInitiatedSignals = Effect.fn("activity.signals.agentInitiated")(
  function* ({
    payload,
    memberIds,
  }: ActivitySignalBuilderInput<{ readonly conversationId: string }>) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation.findUnique({
      where: { id: payload.conversationId },
      select: { createdAt: true },
    });
    const chat = yield* loadAgentChat({ conversationId: payload.conversationId, memberIds });

    if (conversation === null || Option.isNone(chat)) return [];

    return agentNoticeSignals({
      kind: "agent-conversation-initiated",
      chat: chat.value,
      occurrenceKey: `initiation:${payload.conversationId}`,
      occurredAt: conversation.createdAt.getTime(),
      starterId: null,
      memberIds,
      placement: { reason: "agentStarted", tier: "worthKnowing", verb: "openChat", target: null },
    });
  },
);

interface SharedPayload {
  readonly conversationId: string;
  readonly memberId: string;
}

export const conversationSharedSignals = Effect.fn("activity.signals.agentShared")(function* ({
  payload,
  context,
  memberIds,
}: ActivitySignalBuilderInput<SharedPayload>) {
  const db = yield* PrismaService;

  const grant = yield* db.sharedMemberToMemberAgentConversation.findUnique({
    where: {
      memberId_conversationId: {
        memberId: payload.memberId,
        conversationId: payload.conversationId,
      },
    },
    select: { id: true, createdAt: true, grantedById: true },
  });
  const chat = yield* loadAgentChat({ conversationId: payload.conversationId, memberIds });

  if (grant === null || Option.isNone(chat)) return [];

  return agentNoticeSignals({
    kind: "agent-conversation-shared",
    chat: chat.value,
    occurrenceKey: `share:${grant.id}`,
    occurredAt: grant.createdAt.getTime(),
    starterId: context.actorId ?? grant.grantedById,
    memberIds,
    placement: { reason: "agentShared", tier: "worthKnowing", verb: "openChat", target: null },
  });
});
