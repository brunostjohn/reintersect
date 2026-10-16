import type { ToolApprovalDecision } from "./types";
import { Effect } from "effect";
import { AgentApprovalsRPCClient } from "$lib/effect";

export interface AnswerToolInputInput {
  readonly requestId: string;
  readonly action: "accept" | "decline";
  readonly answers?: Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>>;
}

export const answerToolInput = (input: AnswerToolInputInput) =>
  Effect.gen(function* () {
    const client = yield* AgentApprovalsRPCClient;

    return yield* client.AnswerAgentToolInput(input);
  }).pipe(Effect.provide(AgentApprovalsRPCClient.Default));

export interface DecideToolApprovalInput {
  readonly approvalId: string;
  readonly decision: ToolApprovalDecision;
}

export const decideToolApproval = ({ approvalId, decision }: DecideToolApprovalInput) =>
  Effect.gen(function* () {
    const client = yield* AgentApprovalsRPCClient;

    return yield* decision === "approve"
      ? client.ApproveAgentToolCall({ approvalId })
      : client.DenyAgentToolCall({ approvalId });
  }).pipe(Effect.provide(AgentApprovalsRPCClient.Default));
