import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { toolApprovalSignals } from "#activity/signals/agents";
import { createNotification } from "#lib/notifications/index";
import {
  AGENT_ATTENTION_TAGS,
  filterAlreadyNotified,
  readMutedMemberIds,
  readViewingMemberIds,
} from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";

export const AGENT_TOOL_APPROVAL_NOTIFICATION = "agent-tool-approval";

const ApprovalPreview = Schema.Struct({
  toolName: Schema.optional(Schema.String),
  state: Schema.Literal("approval-requested"),
});

export const loadPendingApproval = Effect.fn("AgentToolApproval.loadPending")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, deletedAt: null },
      select: { memberId: true, title: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  if (Option.isNone(conversation)) return Option.none();

  const latest = yield* db.memberAgentConversationAssistantMessage
    .findFirst({
      where: { conversationId },
      orderBy: { createdAt: "desc" },
      select: { id: true, triggeredById: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  if (Option.isNone(latest)) return Option.none();

  const item = yield* db.memberAgentConversationAssistantItem
    .findFirst({
      where: {
        assistantMessageId: latest.value.id,
        preview: { path: ["state"], equals: "approval-requested" },
      },
      orderBy: { partIndex: "desc" },
      select: { toolCallId: true, type: true, preview: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(item, ({ toolCallId, type, preview }) =>
    Option.map(Schema.decodeUnknownOption(ApprovalPreview)(preview), ({ toolName }) => ({
      memberId: latest.value.triggeredById ?? conversation.value.memberId,
      title: conversation.value.title,
      toolCallId,
      tool: toolName ?? type.replace(/^tool-/, ""),
    })),
  );
});

export const AgentToolApprovalNotification = createNotification({
  id: AGENT_TOOL_APPROVAL_NOTIFICATION,
  activity: toolApprovalSignals,
  payload: Schema.Struct({
    conversationId: Schema.String,
    streamId: Schema.optional(Schema.String),
    runEventId: Schema.optional(Schema.String),
  }),
  membersToNotify: Effect.fn("AgentToolApprovalNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const pending = yield* loadPendingApproval(conversationId);
    if (Option.isNone(pending)) return [];

    const recipient = pending.value.memberId;
    const muted = yield* readMutedMemberIds(conversationId, [recipient]);
    return muted.has(recipient) ? [] : [recipient];
  }),
  membersToCreate: (memberIds, { conversationId }) =>
    filterAlreadyNotified({
      conversationId,
      notificationType: AGENT_TOOL_APPROVAL_NOTIFICATION,
      memberIds,
    }),
  filterAlertRecipients: Effect.fn("AgentToolApprovalNotification.filterAlertRecipients")(
    function* (memberIds, { conversationId }) {
      const viewing = yield* readViewingMemberIds(conversationId);

      return memberIds.filter((memberId) => !viewing.has(memberId));
    },
  ),
  create: Effect.fn("AgentToolApprovalNotification.create")(function* ({ conversationId }) {
    const pending = yield* loadPendingApproval(conversationId);
    if (Option.isNone(pending)) return undefined;

    const { title, toolCallId, tool } = pending.value;

    return {
      tags: AGENT_ATTENTION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject: m.activity_notify_tool_approval_subject(),
      body: m.activity_notify_tool_approval_body({ tool }),
      data: {
        conversationId,
        conversationTitle: title,
        toolCallId,
        workflow: AGENT_TOOL_APPROVAL_NOTIFICATION,
        tags: AGENT_ATTENTION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
