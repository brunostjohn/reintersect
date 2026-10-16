import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, Predicate } from "effect";
import { connectorItemsOf } from "@/lib/agents/connectorItems";
import { runWaitsOnMember } from "@/lib/agents/runWaiting";

interface RunWaitingSource {
  readonly conversationId: string;
  readonly message: AgentUIMessage | undefined;
}

const needsConnection = (message: AgentUIMessage | undefined) =>
  Array.some(
    message?.parts ?? [],
    (part) =>
      part.type === "tool-ExecuteConnectorTools" &&
      Array.some(connectorItemsOf(part), ({ status }) => status === "connection-required"),
  );

export const useRunWaitsOnMember = ({ conversationId, message }: RunWaitingSource) => {
  const [approvals] = useQuery(queries.agentToolApprovals.forConversation({ conversationId }));
  const [connections] = useQuery(
    needsConnection(message) ? queries.mcpConnections.mine({}) : undefined,
  );
  const connectedConnectorIds = new Set(
    Array.filterMap(connections ?? [], ({ connectorId, refreshFailedAt }) =>
      Option.liftPredicate(connectorId, () => Predicate.isNullable(refreshFailedAt)),
    ),
  );

  return runWaitsOnMember({
    message,
    approvals: approvals ?? [],
    connectedConnectorIds,
    nowMs: Date.now(),
  });
};
