import type {
  McpAgentTool,
  McpInputRequestRecord,
  McpInputResolution,
  McpToolOutput,
} from "@reintersect/effect/services";
import type { McpInputRequestedOutput } from "./schemas";
import type { IntegrationTurnUser } from "./types";
import { createId } from "@paralleldrive/cuid2";
import {
  AnalyticsService,
  MCP_INPUT_REQUEST_TTL,
  mcpInputResponsesOf,
  putMcpInputRequest,
  type RedisClientService,
  readMcpInputResolution,
  resolveMcpInputRequest,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Stream } from "effect";
import { awaitMemberAnswer, type MemberAnswerEndedBy } from "#ai/approvals/wait";
import { scheduleAgentAttention } from "#notifications/agentAttentionRequests";

const MCP_INPUT_MAX_ROUNDS = 3;

const EXPIRED: McpInputResolution = { _tag: "Expired" };

export const INPUT_REQUESTED_MODEL_OUTPUT = {
  type: "text" as const,
  value: "The integration is waiting for the member to answer its request.",
};

type InputRequiredOutput = Extract<McpToolOutput, { readonly status: "input-required" }>;

export type McpInputToolOutput = McpToolOutput | McpInputRequestedOutput;

export interface McpInputTurn {
  readonly conversationId: string;
  readonly user: IntegrationTurnUser;
}

type McpInputTool = Pick<McpAgentTool, "connectorName" | "toolName" | "call">;

interface OpenInputRequestOptions {
  readonly turn: McpInputTurn;
  readonly toolCallId: string;
  readonly output: InputRequiredOutput;
}

const openInputRequest = Effect.fn("ai.integrations.openMcpInput")(function* ({
  turn,
  toolCallId,
  output,
}: OpenInputRequestOptions) {
  const now = yield* Clock.currentTimeMillis;
  const requestId = yield* Effect.sync(createId);

  const record: McpInputRequestRecord = {
    requestId,
    memberId: turn.user.memberId,
    organizationId: turn.user.orgId,
    conversationId: turn.conversationId,
    toolCallId,
    connectorId: output.connectorId,
    requests: output.requests,
    createdAt: now,
    expiresAt: now + Duration.toMillis(MCP_INPUT_REQUEST_TTL),
  };

  yield* putMcpInputRequest(record);
  yield* scheduleAgentAttention({
    conversationId: turn.conversationId,
    inputRequestId: requestId,
    idempotencyKey: `input-${requestId}`,
  });

  return record;
});

const requestedOutputOf = (
  record: McpInputRequestRecord,
  tool: Pick<McpInputTool, "connectorName" | "toolName">,
): McpInputRequestedOutput => ({
  status: "input-requested",
  requestId: record.requestId,
  connectorId: record.connectorId,
  connectorName: tool.connectorName,
  toolTitle: tool.toolName,
  memberId: record.memberId,
  requests: Array.map(record.requests, ({ key, method, message, requestedSchema }) => ({
    key,
    method,
    mode: "form",
    ...(message === undefined ? {} : { message }),
    ...(requestedSchema === undefined ? {} : { requestedSchema }),
  })),
  expiresAt: record.expiresAt,
});

const readResolution = (requestId: string) =>
  readMcpInputResolution(requestId).pipe(
    Effect.catchTag("McpInputStorageError", () =>
      Effect.logWarning("Could not read an MCP input answer, so it checks again", {
        requestId,
      }).pipe(Effect.as(Option.none<McpInputResolution>())),
    ),
  );

interface ExpireInputOptions {
  readonly turn: McpInputTurn;
  readonly record: McpInputRequestRecord;
  readonly endedBy: MemberAnswerEndedBy;
}

const expireInputRequest = Effect.fn("ai.integrations.expireMcpInput")(function* ({
  turn,
  record,
  endedBy,
}: ExpireInputOptions) {
  const analytics = yield* AnalyticsService;

  const won = yield* resolveMcpInputRequest(record.requestId, EXPIRED).pipe(
    Effect.catchTag("McpInputStorageError", () => Effect.succeed(true)),
  );

  if (!won) return Option.getOrElse(yield* readResolution(record.requestId), () => EXPIRED);

  const now = yield* Clock.currentTimeMillis;

  yield* analytics
    .forSubject(turn.user)
    .capture("agent_tool_input_resolved", {
      conversation_id: record.conversationId,
      request_id: record.requestId,
      tool_call_id: record.toolCallId,
      connector_id: record.connectorId,
      resolution: "expired",
      ended_by: endedBy,
      field_count: 0,
      wait_ms: Math.max(0, now - record.createdAt),
      $insert_id: `agent-tool-input-resolved-${record.requestId}`,
    })
    .pipe(
      logAndIgnoreFailure({
        label: "Failed to record an expired MCP input request",
        context: { requestId: record.requestId },
      }),
    );

  return EXPIRED;
});

export interface McpOutputsWithInputOptions {
  readonly turn: McpInputTurn;
  readonly tool: McpInputTool;
  readonly input: unknown;
  readonly toolCallId: string;
  readonly first: McpToolOutput;
}

export const mcpOutputsWithInput = ({
  turn,
  tool,
  input,
  toolCallId,
  first,
}: McpOutputsWithInputOptions) => {
  const answered = (
    output: InputRequiredOutput,
    resolution: McpInputResolution,
    remaining: number,
  ): Stream.Stream<McpInputToolOutput, never, AnalyticsService | RedisClientService> =>
    resolution._tag === "Expired"
      ? Stream.make(output)
      : Stream.unwrap(
          Effect.map(
            tool.call({
              arguments: input,
              inputResponses: mcpInputResponsesOf(output.requests, resolution),
              ...(output.requestState === undefined ? {} : { requestState: output.requestState }),
            }),
            (next) => round(next, remaining - 1),
          ),
        );

  const round = (
    output: McpToolOutput,
    remaining: number,
  ): Stream.Stream<McpInputToolOutput, never, AnalyticsService | RedisClientService> =>
    output.status !== "input-required" || remaining === 0
      ? Stream.make(output)
      : Stream.unwrap(
          openInputRequest({ turn, toolCallId, output }).pipe(
            Effect.map((record) =>
              Stream.concat(
                Stream.succeed<McpInputToolOutput>(requestedOutputOf(record, tool)),
                Stream.unwrap(
                  Effect.map(
                    awaitMemberAnswer({
                      requestId: record.requestId,
                      expiresAt: record.expiresAt,
                      read: readResolution(record.requestId),
                      expire: (endedBy) => expireInputRequest({ turn, record, endedBy }),
                    }),
                    (resolution) => answered(output, resolution, remaining),
                  ),
                ),
              ),
            ),
            Effect.catchTag("McpInputStorageError", () =>
              Effect.logWarning("Could not ask the member for MCP input", {
                connectorId: output.connectorId,
              }).pipe(Effect.as(Stream.succeed<McpInputToolOutput>(output))),
            ),
          ),
        );

  return round(first, MCP_INPUT_MAX_ROUNDS);
};
