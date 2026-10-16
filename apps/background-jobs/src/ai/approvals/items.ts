import type { AgentToolApprovalStatus } from "@reintersect/database/generatedClient";
import type { ToolApprovalSummary, ToolApprovalTurn, ToolItemGateEvent } from "./types";
import { Effect, Stream } from "effect";
import { scheduleAgentAttention } from "#notifications/agentAttentionRequests";
import { refusedOutputOf } from "./refusals";
import { openToolApproval } from "./store";
import { awaitToolApprovalDecision } from "./wait";

export interface GateToolItemOptions<A, E, R> {
  readonly turn: ToolApprovalTurn;
  readonly toolCallId: string;
  readonly itemIndex: number;
  readonly toolName: string;
  readonly input: unknown;
  readonly summary: ToolApprovalSummary;
  readonly run: Stream.Stream<A, E, R>;
}

const refusedItem = <A>(approvalId: string, status: AgentToolApprovalStatus) =>
  Stream.succeed<ToolItemGateEvent<A>>({
    _tag: "ApprovalRefused",
    refusal: refusedOutputOf(approvalId, status),
  });

export const gateToolItem = <A, E, R>({
  turn,
  toolCallId,
  itemIndex,
  toolName,
  input,
  summary,
  run,
}: GateToolItemOptions<A, E, R>) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const { approval, waitable } = yield* openToolApproval({
        turn,
        toolCallId,
        itemIndex,
        toolName,
        input,
        summary,
      });

      if (!waitable) return refusedItem<A>(approval.id, approval.status);

      yield* scheduleAgentAttention({
        conversationId: turn.conversationId,
        approvalId: approval.id,
        idempotencyKey: `approval-${approval.id}`,
      });

      const decided = awaitToolApprovalDecision({ turn, approval }).pipe(
        Effect.map((status) =>
          status === "Approved"
            ? Stream.concat(
                Stream.succeed<ToolItemGateEvent<A>>({ _tag: "Approved", approvalId: approval.id }),
                Stream.map(run, (output): ToolItemGateEvent<A> => ({ _tag: "Output", output })),
              )
            : refusedItem<A>(approval.id, status),
        ),
      );

      return Stream.concat(
        Stream.succeed<ToolItemGateEvent<A>>({
          _tag: "ApprovalRequested",
          approvalId: approval.id,
          expiresAt: approval.expiresAt.getTime(),
          summary,
        }),
        Stream.unwrap(decided),
      );
    }),
  ).pipe(Stream.withSpan("ai.toolApproval.item", { attributes: { toolName, itemIndex } }));
