import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { createNotification } from "#lib/notifications/index";
import {
  AGENT_ATTENTION_BODY_LENGTH_LIMIT,
  AGENT_ATTENTION_TAGS,
  describePendingTool,
  filterAlreadyNotified,
  loadPendingAttention,
  readMutedMemberIds,
  readViewingMemberIds,
} from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";

export const AgentNeedsAttentionNotification = createNotification({
  id: "agent-needs-attention",
  payload: Schema.Struct({
    conversationId: Schema.String,
  }),
  membersToNotify: Effect.fn("AgentNeedsAttentionNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const pending = yield* loadPendingAttention(conversationId);
    if (Option.isNone(pending)) return [];

    const recipient = pending.value.memberId;
    const viewing = yield* readViewingMemberIds(conversationId);
    const muted = yield* readMutedMemberIds(conversationId, [recipient]);

    if (viewing.has(recipient) || muted.has(recipient)) return [];

    return yield* filterAlreadyNotified({
      conversationId,
      notificationType: "agent-needs-attention",
      memberIds: [recipient],
    });
  }),
  create: Effect.fn("AgentNeedsAttentionNotification.create")(function* ({ conversationId }) {
    const pending = yield* loadPendingAttention(conversationId);

    if (Option.isNone(pending)) return undefined;

    const { reason, subject, body } = yield* describePendingTool(pending.value.part, "Your");

    return {
      tags: AGENT_ATTENTION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject,
      body: body.replace(/\s+/g, " ").trim().slice(0, AGENT_ATTENTION_BODY_LENGTH_LIMIT),
      data: {
        conversationId,
        conversationTitle: pending.value.title,
        reason,
        workflow: "agent-needs-attention",
        tags: AGENT_ATTENTION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
