import { logRpcFailure } from "#utils/rpcFailures";
import { answerAgentToolInput } from "./answerInput";
import { decideAgentToolApproval } from "./decide";
import { AgentApprovalsRPC } from "./rpc";

const logFailure = logRpcFailure({ scope: "agentApprovals", infrastructureTags: ["DbError"] });

export const AgentApprovalsRPCLive = AgentApprovalsRPC.toLayer({
  ApproveAgentToolCall: ({ approvalId }) =>
    decideAgentToolApproval({ approvalId, decision: "approve" }).pipe(logFailure("approve")),
  DenyAgentToolCall: ({ approvalId }) =>
    decideAgentToolApproval({ approvalId, decision: "deny" }).pipe(logFailure("deny")),
  AnswerAgentToolInput: (payload) => answerAgentToolInput(payload).pipe(logFailure("answerInput")),
});
