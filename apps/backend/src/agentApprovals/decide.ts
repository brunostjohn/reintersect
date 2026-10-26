import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  resolveActivityRequest,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { dbFailure } from "#apps/registry/access";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { AgentToolApprovalNotApproverError, AgentToolApprovalNotFoundError } from "./errors";
import { AgentToolApprovalDecidedStatus } from "./rpc";

const SIGNAL_SEND_TIMEOUT = Duration.seconds(1);

const DECISION_STATUS = { approve: "Approved", deny: "Denied" } as const;

const ANALYTICS_DECISION = { Approved: "approved", Denied: "denied", Expired: "expired" } as const;

const storedOutcome = Effect.fn("agentApprovals.storedOutcome")(function* (approvalId: string) {
  const db = yield* PrismaService;

  const { status } = yield* db.agentToolApproval
    .findUniqueOrThrow({ where: { id: approvalId }, select: { status: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the approval decision")));

  return {
    approvalId,
    status: yield* Schema.decodeUnknown(AgentToolApprovalDecidedStatus)(status).pipe(Effect.orDie),
  };
});

export interface DecideAgentToolApprovalOptions {
  readonly approvalId: string;
  readonly decision: keyof typeof DECISION_STATUS;
}

export const decideAgentToolApproval = Effect.fn("agentApprovals.decide")(function* ({
  approvalId,
  decision,
}: DecideAgentToolApprovalOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const redis = yield* RedisClientService;
  const current = yield* CurrentOrgAndMember;

  const approval = yield* db.agentToolApproval
    .findFirst({
      where: { id: approvalId, conversation: { organizationId: current.org.id } },
      select: {
        id: true,
        memberId: true,
        conversationId: true,
        toolCallId: true,
        appId: true,
        connectorId: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        conversation: { select: { conversationType: true } },
      },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the approval")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AgentToolApprovalNotFoundError({ approvalId })),
      ),
    );

  if (approval.memberId !== current.member.id) {
    return yield* new AgentToolApprovalNotApproverError({ approvalId });
  }

  const settleInActivity = resolveActivityRequest({
    subject: { kind: "agentChat", id: approval.conversationId },
    requestIdentity: `approval:${approvalId}`,
    actorId: approval.memberId,
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Failed to settle the approval in Activity",
      context: { approvalId },
    }),
  );

  if (approval.status !== "Pending") {
    yield* settleInActivity;

    return { approvalId, status: approval.status };
  }

  const now = yield* Clock.currentTimeMillis;
  const status: typeof AgentToolApprovalDecidedStatus.Type =
    approval.expiresAt.getTime() > now ? DECISION_STATUS[decision] : "Expired";
  const { count } = yield* db.agentToolApproval
    .updateMany({
      where: { id: approvalId, status: "Pending" },
      data: { status, decidedAt: new Date(now) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to record the approval decision")));

  if (count === 0) {
    yield* settleInActivity;

    return yield* storedOutcome(approvalId);
  }

  yield* analytics.sessionFromAuth(current).capture("agent_tool_approval_decided", {
    conversation_id: approval.conversationId,
    approval_id: approvalId,
    tool_call_id: approval.toolCallId,
    ...(approval.appId !== null && { app_id: approval.appId }),
    ...(approval.connectorId !== null && { connector_id: approval.connectorId }),
    decision: ANALYTICS_DECISION[status],
    ended_by: status === "Expired" ? "timeout" : "member",
    wait_ms: Math.max(0, now - approval.createdAt.getTime()),
    agent_kind: approval.conversation.conversationType,
    $insert_id: `agent-tool-approval-decided-${approvalId}`,
  });

  yield* redis.oneShot(approvalId).send.pipe(
    Effect.timeoutOption(SIGNAL_SEND_TIMEOUT),
    logAndIgnoreFailure({
      label: "Failed to signal an approval decision to the waiting turn",
      context: { approvalId },
    }),
  );
  yield* settleInActivity;

  return { approvalId, status };
});
