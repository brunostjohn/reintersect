import type { ConnectorItemView } from "$lib/components/agents/parts/types";
import type { RunWait } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { getConnectorItemActivity } from "$lib/components/agents/parts/connectorItemActivity";

type ConnectorNameLookup = (connectorId: string) => string | undefined;

export interface RunWaitingLineOptions {
  readonly wait: RunWait;
  readonly connectorName: ConnectorNameLookup | undefined;
}

const itemAppName = (item: ConnectorItemView, connectorName: ConnectorNameLookup | undefined) => {
  const connectorId = item.connection?.connectorId ?? item.connector?.id;

  return (
    (connectorId === undefined ? undefined : connectorName?.(connectorId)) ??
    item.connector?.name ??
    item.toolkitName ??
    m.common_labels_an_app()
  );
};

const itemLine = (item: ConnectorItemView, connectorName: ConnectorNameLookup | undefined) =>
  Match.value(item.status).pipe(
    Match.when("input-requested", () =>
      m.agent_approvals_activity_mcp_waiting_input({
        connectorName: item.input?.connectorName ?? itemAppName(item, connectorName),
      }),
    ),
    Match.when("connection-required", () =>
      item.connection?.requiredScope === undefined
        ? m.circles_run_needs_access({ app: itemAppName(item, connectorName) })
        : m.mcp_connectors_run_needs_more_access({
            connectorName: itemAppName(item, connectorName),
          }),
    ),
    Match.orElse(
      () => getConnectorItemActivity({ item, provider: undefined, call: undefined }).label,
    ),
  );

export const getRunWaitingLine = ({ wait, connectorName }: RunWaitingLineOptions) =>
  Match.value(wait).pipe(
    Match.when({ kind: "approval" }, () => ({
      text: m.common_status_waiting_for_approval(),
      key: "waiting:approval",
    })),
    Match.when({ kind: "item" }, ({ item }) => ({
      text: itemLine(item, connectorName),
      key: `waiting:${item.index}:${item.status}`,
    })),
    Match.exhaustive,
  );
