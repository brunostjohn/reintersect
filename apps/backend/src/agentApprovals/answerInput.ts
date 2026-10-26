import type { McpInputResolution } from "@reintersect/effect/services";
import type { AgentToolInputAnswerPayload } from "./rpc";
import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  resolveActivityRequest,
} from "@reintersect/background-jobs";
import {
  AnalyticsService,
  mcpInputFieldCount,
  RedisClientService,
  readMcpInputRequest,
  readMcpInputResolution,
  resolveMcpInputRequest,
  validateMcpInputAnswers,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Either, Match, Option } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import {
  AgentToolInputInvalidError,
  AgentToolInputNotFoundError,
  AgentToolInputNotRequesterError,
  AgentToolInputUnavailableError,
} from "./errors";

const SIGNAL_SEND_TIMEOUT = Duration.seconds(1);

const statusOf = (resolution: McpInputResolution) =>
  Match.value(resolution).pipe(
    Match.tag("Answered", () => "Answered" as const),
    Match.tag("Declined", () => "Declined" as const),
    Match.tag("Expired", () => "Expired" as const),
    Match.exhaustive,
  );

export const answerAgentToolInput = Effect.fn("agentApprovals.answerInput")(function* ({
  requestId,
  action,
  answers = {},
}: typeof AgentToolInputAnswerPayload.Type) {
  const analytics = yield* AnalyticsService;
  const redis = yield* RedisClientService;
  const current = yield* CurrentOrgAndMember;

  const unavailable = () => new AgentToolInputUnavailableError({ requestId });

  const record = yield* readMcpInputRequest(requestId).pipe(
    Effect.mapError(unavailable),
    Effect.map(Option.filter(({ organizationId }) => organizationId === current.org.id)),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new AgentToolInputNotFoundError({ requestId })),
        onSome: Effect.succeed,
      }),
    ),
  );

  if (record.memberId !== current.member.id) {
    return yield* new AgentToolInputNotRequesterError({ requestId });
  }

  const existing = yield* readMcpInputResolution(requestId).pipe(Effect.mapError(unavailable));

  if (Option.isSome(existing)) return { requestId, status: statusOf(existing.value) };

  const now = yield* Clock.currentTimeMillis;

  if (now >= record.expiresAt) return { requestId, status: "Expired" as const };

  const resolution = yield* Match.value(action).pipe(
    Match.when("decline", () => Effect.succeed<McpInputResolution>({ _tag: "Declined" })),
    Match.when("accept", () =>
      Either.match(validateMcpInputAnswers({ requests: record.requests, answers }), {
        onLeft: (issues) => Effect.fail(new AgentToolInputInvalidError({ requestId, issues })),
        onRight: (valid) =>
          Effect.succeed<McpInputResolution>({ _tag: "Answered", answers: valid }),
      }),
    ),
    Match.exhaustive,
  );
  const won = yield* resolveMcpInputRequest(requestId, resolution).pipe(
    Effect.mapError(unavailable),
  );

  if (!won) {
    const settled = yield* readMcpInputResolution(requestId).pipe(Effect.mapError(unavailable));

    return { requestId, status: statusOf(Option.getOrElse(settled, () => resolution)) };
  }

  yield* analytics.sessionFromAuth(current).capture("agent_tool_input_resolved", {
    conversation_id: record.conversationId,
    request_id: requestId,
    tool_call_id: record.toolCallId,
    connector_id: record.connectorId,
    resolution: resolution._tag === "Answered" ? "answered" : "declined",
    ended_by: "member",
    field_count: resolution._tag === "Answered" ? mcpInputFieldCount(resolution.answers) : 0,
    wait_ms: Math.max(0, now - record.createdAt),
    $insert_id: `agent-tool-input-resolved-${requestId}`,
  });

  yield* redis.oneShot(requestId).send.pipe(
    Effect.timeoutOption(SIGNAL_SEND_TIMEOUT),
    logAndIgnoreFailure({
      label: "Failed to signal an MCP input answer to the waiting turn",
      context: { requestId },
    }),
  );
  yield* resolveActivityRequest({
    subject: { kind: "agentChat", id: record.conversationId },
    requestIdentity: `input:${requestId}`,
    actorId: record.memberId,
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Failed to settle the MCP input request in Activity",
      context: { requestId },
    }),
  );

  return { requestId, status: statusOf(resolution) };
});
