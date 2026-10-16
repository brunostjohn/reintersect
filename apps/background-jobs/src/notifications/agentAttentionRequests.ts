import type { PendingAttention } from "#notifications/agentAttention";
import { PrismaService } from "@reintersect/database";
import { readMcpInputRequest, readMcpInputResolution } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { AGENT_ATTENTION_NOTIFICATION_DELAY } from "#notifications/agentAttention";

const MISSING_APP_NAME = "an app";

export interface AgentAttentionRequest {
  readonly conversationId: string;
  readonly approvalId?: string;
  readonly inputRequestId?: string;
}

const loadConversation = Effect.fn("agentAttention.loadWaitingConversation")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, deletedAt: null },
      select: { organizationId: true, title: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});

export const loadPendingApprovalAttention = Effect.fn("agentAttention.loadPendingApproval")(
  function* (conversationId: string, approvalId: string) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const approval = yield* db.agentToolApproval
      .findFirst({
        where: {
          id: approvalId,
          conversationId,
          status: "Pending",
          expiresAt: { gt: new Date(now) },
          conversation: { deletedAt: null },
        },
        select: {
          memberId: true,
          app: { select: { name: true } },
          connector: { select: { name: true } },
          conversation: { select: { organizationId: true, title: true } },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    return Option.map(
      approval,
      ({ memberId, app, connector, conversation }): PendingAttention => ({
        memberId,
        organizationId: conversation.organizationId,
        title: conversation.title,
        part: { type: "approval", appName: app?.name ?? connector?.name ?? MISSING_APP_NAME },
      }),
    );
  },
);

export const loadPendingInputAttention = Effect.fn("agentAttention.loadPendingInput")(function* (
  conversationId: string,
  requestId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const request = Option.filter(
    yield* readMcpInputRequest(requestId),
    (record) => record.conversationId === conversationId && record.expiresAt > now,
  );

  if (Option.isNone(request)) return Option.none<PendingAttention>();
  if (Option.isSome(yield* readMcpInputResolution(requestId)))
    return Option.none<PendingAttention>();

  const conversation = yield* loadConversation(conversationId);
  const connector = yield* db.mcpConnector.findFirst({
    where: { id: request.value.connectorId },
    select: { name: true },
  });

  return Option.map(
    Option.filter(
      conversation,
      ({ organizationId }) => organizationId === request.value.organizationId,
    ),
    ({ organizationId, title }): PendingAttention => ({
      memberId: request.value.memberId,
      organizationId,
      title,
      part: { type: "input", connectorName: connector?.name ?? MISSING_APP_NAME },
    }),
  );
});

export const loadAttentionRequest = ({
  conversationId,
  approvalId,
  inputRequestId,
}: AgentAttentionRequest) =>
  approvalId === undefined
    ? Option.match(Option.fromNullable(inputRequestId), {
        onNone: () => Effect.succeed(Option.none<PendingAttention>()),
        onSome: (requestId) => loadPendingInputAttention(conversationId, requestId),
      })
    : loadPendingApprovalAttention(conversationId, approvalId);

export const scheduleAgentAttention = Effect.fn("agentAttention.schedule")(
  function* (request: AgentAttentionRequest & { readonly idempotencyKey: string }) {
    const notifications = yield* Effect.serviceOption(Notifications);
    const delay = yield* AGENT_ATTENTION_NOTIFICATION_DELAY;

    const { idempotencyKey, ...payload } = request;

    yield* Option.match(notifications, {
      onNone: () =>
        Effect.logInfo("Skipped an agent attention notification without a notification queue", {
          conversationId: payload.conversationId,
        }),
      onSome: (notify) =>
        notify("agent-needs-attention", {
          payload,
          idempotencyKey,
          delay: Duration.toMillis(delay),
        }),
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not schedule an agent attention notification", { cause }),
  ),
);
