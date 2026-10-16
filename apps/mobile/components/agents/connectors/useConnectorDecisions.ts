import type { AgentToolApprovalOutcome, AgentToolInputOutcome } from "@reintersect/backend/client";
import type { McpInputAnswers, ToolApprovalDecision } from "@/lib/agents/types";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { eq } from "@/lib/effect/client";
import { AgentApprovalsRPCClient } from "@/lib/effect/rpc";

interface DecideInput {
  readonly approvalId: string;
  readonly decision: ToolApprovalDecision;
}

interface AnswerInput {
  readonly requestId: string;
  readonly action: "accept" | "decline";
  readonly answers?: McpInputAnswers;
}

interface DecisionCallbacks<Outcome> {
  readonly onSuccess: (outcome: Outcome) => void;
  readonly onError: (error: unknown) => void;
}

const decideApproval = Effect.fnUntraced(function* ({ approvalId, decision }: DecideInput) {
  const client = yield* AgentApprovalsRPCClient;

  return yield* decision === "approve"
    ? client.ApproveAgentToolCall({ approvalId })
    : client.DenyAgentToolCall({ approvalId });
});

const answerInput = Effect.fnUntraced(function* (input: AnswerInput) {
  const client = yield* AgentApprovalsRPCClient;

  return yield* client.AnswerAgentToolInput(input);
});

export const useDecideApproval = (
  approvalId: string,
  { onSuccess, onError }: DecisionCallbacks<typeof AgentToolApprovalOutcome.Type>,
) =>
  useMutation(
    eq.mutationOptions({
      mutationKey: ["agentApprovals", "decide", approvalId],
      mutationFn: decideApproval,
      onSuccess,
      onError,
    }),
  );

export const useAnswerInput = (
  requestId: string,
  { onSuccess, onError }: DecisionCallbacks<typeof AgentToolInputOutcome.Type>,
) =>
  useMutation(
    eq.mutationOptions({
      mutationKey: ["agentApprovals", "answerInput", requestId],
      mutationFn: answerInput,
      onSuccess,
      onError,
    }),
  );
