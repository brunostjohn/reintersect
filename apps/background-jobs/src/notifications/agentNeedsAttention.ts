import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { needsAttentionSignals } from "#activity/signals/agentRequests";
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
import { loadAttentionRequest } from "#notifications/agentAttentionRequests";
import { NotificationKeys } from "#notifications/utils";

const PendingAttentionPayload = Schema.Struct({
  conversationId: Schema.String,
  approvalId: Schema.optional(Schema.String),
  inputRequestId: Schema.optional(Schema.String),
  streamId: Schema.optional(Schema.String),
  runEventId: Schema.optional(Schema.String),
});

const loadAttention = (payload: typeof PendingAttentionPayload.Type) =>
  payload.approvalId === undefined && payload.inputRequestId === undefined
    ? loadPendingAttention(payload.conversationId)
    : loadAttentionRequest(payload);

export const AgentNeedsAttentionNotification = createNotification({
  id: "agent-needs-attention",
  activity: needsAttentionSignals,
  payload: PendingAttentionPayload,
  membersToNotify: Effect.fn("AgentNeedsAttentionNotification.membersToNotify")(
    function* (payload) {
      const { conversationId } = payload;
      const pending = yield* loadAttention(payload);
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
    },
  ),
  create: Effect.fn("AgentNeedsAttentionNotification.create")(function* (payload) {
    const { conversationId } = payload;
    const pending = yield* loadAttention(payload);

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
