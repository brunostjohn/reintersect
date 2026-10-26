import type { ToolApprovalEndedBy, ToolApprovalSummary, ToolApprovalTurn } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option } from "effect";
import { cancelSubjectRequest } from "#activity/cancelRequests";
import { ACTIVITY_SETTLE_RETRY_SCHEDULE } from "#activity/resolveRequest";
import { toolArgumentsDigest } from "./digest";

const TOOL_APPROVAL_TTL = Duration.minutes(15);

const APPROVAL_SELECT = {
  id: true,
  toolCallId: true,
  appId: true,
  connectorId: true,
  status: true,
  argumentsDigest: true,
  expiresAt: true,
  createdAt: true,
} as const;

export interface OpenToolApprovalOptions {
  readonly turn: ToolApprovalTurn;
  readonly toolCallId: string;
  readonly itemIndex?: number;
  readonly toolName: string;
  readonly input: unknown;
  readonly summary: ToolApprovalSummary;
}

export const openToolApproval = Effect.fn("ai.toolApproval.open")(function* ({
  turn,
  toolCallId,
  itemIndex = 0,
  toolName,
  input,
  summary,
}: OpenToolApprovalOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const argumentsDigest = toolArgumentsDigest(input);
  const { count } = yield* db.agentToolApproval.createMany({
    data: [
      {
        id: createId(),
        conversationId: turn.conversationId,
        toolCallId,
        itemIndex,
        memberId: turn.user.memberId,
        appId: summary.appId,
        connectorId: summary.connectorId,
        toolName,
        argumentsDigest,
        expiresAt: new Date(now + Duration.toMillis(TOOL_APPROVAL_TTL)),
      },
    ],
    skipDuplicates: true,
  });
  const approval = yield* db.agentToolApproval.findUniqueOrThrow({
    where: {
      conversationId_toolCallId_itemIndex: {
        conversationId: turn.conversationId,
        toolCallId,
        itemIndex,
      },
    },
    select: APPROVAL_SELECT,
  });

  return {
    approval,
    waitable:
      count === 1 ||
      (approval.status === "Pending" && approval.argumentsDigest === argumentsDigest),
  };
});

export type OpenedToolApproval = Effect.Effect.Success<ReturnType<typeof openToolApproval>>;

export type StoredToolApproval = OpenedToolApproval["approval"];

export const readToolApprovalStatus = Effect.fn("ai.toolApproval.readStatus")(function* (
  approvalId: string,
) {
  const db = yield* PrismaService;

  return yield* db.agentToolApproval
    .findUnique({ where: { id: approvalId }, select: { status: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(
        Option.match({ onNone: () => "Expired" as const, onSome: ({ status }) => status }),
      ),
    );
});

export interface ExpireToolApprovalOptions {
  readonly turn: ToolApprovalTurn;
  readonly approval: StoredToolApproval;
  readonly endedBy: Exclude<ToolApprovalEndedBy, "member">;
}

export const expireToolApproval = Effect.fn("ai.toolApproval.expire")(function* ({
  turn,
  approval,
  endedBy,
}: ExpireToolApprovalOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const now = yield* Clock.currentTimeMillis;
  const { count } = yield* db.agentToolApproval.updateMany({
    where: { id: approval.id, status: "Pending" },
    data: { status: "Expired", decidedAt: new Date(now) },
  });

  if (count === 0) return yield* readToolApprovalStatus(approval.id);

  yield* analytics.forSubject(turn.user).capture("agent_tool_approval_decided", {
    conversation_id: turn.conversationId,
    approval_id: approval.id,
    tool_call_id: approval.toolCallId,
    ...(approval.appId !== null && { app_id: approval.appId }),
    ...(approval.connectorId !== null && { connector_id: approval.connectorId }),
    decision: "expired",
    ended_by: endedBy,
    wait_ms: Math.max(0, now - approval.createdAt.getTime()),
    agent_kind: turn.agentKind,
    $insert_id: `agent-tool-approval-decided-${approval.id}`,
  });
  yield* cancelSubjectRequest({
    subject: { kind: "agentChat", id: turn.conversationId },
    requestIdentity: `approval:${approval.id}`,
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Failed to end an expired approval in Activity",
      context: { approvalId: approval.id },
    }),
  );

  return "Expired" as const;
});
