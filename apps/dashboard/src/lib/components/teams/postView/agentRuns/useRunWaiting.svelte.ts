import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { RunWaitingApproval } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useApprovalClock } from "$lib/components/agents/approvals";
import { mcpConnectionStateOf } from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";
import { useZeroQuery } from "$lib/components/zero";
import { memberItemsOf, runWaitOf } from "./runWaiting";

interface RunWaitingSources {
  readonly message: () => AgentUIMessage | undefined;
  readonly approvals: () => ReadonlyArray<RunWaitingApproval>;
}

export const useRunWaiting = ({ message, approvals }: RunWaitingSources) => {
  const items = $derived(memberItemsOf(message()));
  const needsConnections = $derived(
    Array.some(items, ({ status }) => status === "connection-required"),
  );
  const connections = useZeroQuery(() =>
    needsConnections ? queries.mcpConnections.mine({}) : undefined,
  );
  const connectedConnectorIds = $derived(
    new Set(
      Array.filterMap(connections.current ?? [], (connection) =>
        Option.liftPredicate(
          connection.connectorId,
          () => mcpConnectionStateOf(connection) === "connected",
        ),
      ),
    ),
  );
  const clock = useApprovalClock(() => items.length > 0 || approvals().length > 0);
  const wait = $derived(
    runWaitOf({ items, approvals: approvals(), connectedConnectorIds, nowMs: clock.nowMs }),
  );

  return {
    get wait() {
      return wait;
    },
  };
};
