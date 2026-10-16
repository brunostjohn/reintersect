import type { ConnectorItemView } from "$lib/components/agents/parts/types";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useApprovalClock } from "$lib/components/agents/approvals";
import { isWaitingItem } from "$lib/components/agents/parts/connectorItems";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import { mcpConnectionStateOf } from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";
import { useZeroQuery } from "$lib/components/zero";
import { executeItemRequestOf } from "./executeItemRequest";

interface ExecuteApprovalSources {
  readonly conversationId: () => string | undefined;
  readonly toolCallId: () => string;
}

interface ExecuteRequestSources {
  readonly approvals: ExecuteApprovals;
  readonly items: () => ReadonlyArray<ConnectorItemView>;
}

export const useExecuteApprovals = ({ conversationId, toolCallId }: ExecuteApprovalSources) => {
  const approvals = useZeroQuery(() => {
    const id = conversationId();

    return id === undefined
      ? undefined
      : queries.agentToolApprovals.forConversation({ conversationId: id });
  });

  const rows = $derived(
    Array.filter(approvals.current ?? [], (row) => row.toolCallId === toolCallId()),
  );
  const awaitingRow = $derived(Array.some(rows, ({ status }) => status === "Pending"));

  return {
    get rows() {
      return rows;
    },
    get awaitingRow() {
      return awaitingRow;
    },
  };
};

export type ExecuteApprovals = ReturnType<typeof useExecuteApprovals>;

export const useExecuteRequests = ({ approvals, items }: ExecuteRequestSources) => {
  const apps = useIntegrationInstalledApps();

  const needsConnections = $derived(
    Array.some(
      items(),
      ({ status, connection }) => status === "connection-required" && connection !== undefined,
    ),
  );
  const connections = useZeroQuery(() =>
    needsConnections ? queries.mcpConnections.mine({}) : undefined,
  );
  const connectedConnectorIds = $derived(
    connections.complete
      ? new Set(
          Array.map(
            Array.filter(
              connections.current ?? [],
              (connection) => mcpConnectionStateOf(connection) === "connected",
            ),
            ({ connectorId }) => connectorId,
          ),
        )
      : undefined,
  );
  const clock = useApprovalClock(() => approvals.awaitingRow || Array.some(items(), isWaitingItem));

  return {
    requestFor: (item: ConnectorItemView) =>
      executeItemRequestOf({
        item,
        rows: approvals.rows,
        nowMs: clock.nowMs,
        apps,
        connectedConnectorIds,
      }),
  };
};
