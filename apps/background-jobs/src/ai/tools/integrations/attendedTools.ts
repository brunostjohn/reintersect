import type { ToolSet } from "ai";
import type { ToolApprovalTurn } from "#ai/approvals/index";
import { Effect } from "effect";
import { makeToolApprovalGate } from "#ai/approvals/index";
import { loadIntegrationAgentTools } from "./toolset";

export const loadAttendedIntegrationTools = Effect.fn("ai.integrations.attendedTools")(function* ({
  conversationId,
  user,
  agentKind,
}: ToolApprovalTurn) {
  const integrationTools = yield* loadIntegrationAgentTools({
    user,
    mode: "attended",
    insertHost: { kind: "chat" },
  });
  const approvals = yield* makeToolApprovalGate({ conversationId, user, agentKind });

  return <TOOLS extends ToolSet>(tools: TOOLS) =>
    approvals.apply({ ...integrationTools, ...tools });
});
