import type { WorkspaceMcpConnectorsResult } from "@reintersect/zero";
import type { McpConnectorView } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { wrapApollo } from "@/lib/apolloCdn";

type ConnectorRow = WorkspaceMcpConnectorsResult[number];

const NO_CONNECTORS: readonly ConnectorRow[] = [];

const viewOf = (row: ConnectorRow): McpConnectorView => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  iconUrl: wrapApollo(row.app?.iconAssetId),
});

export const useMcpConnectorList = (enabled: boolean) => {
  const [rows, details] = useQuery(enabled ? queries.mcpConnectors.workspace({}) : undefined);

  return {
    connectors: Array.map(rows ?? NO_CONNECTORS, viewOf),
    complete: details?.type === "complete",
  };
};

export const useMcpConnector = (connectorId: string | undefined) => {
  const { connectors, complete } = useMcpConnectorList(connectorId !== undefined);

  return {
    connector: pipe(
      Array.findFirst(connectors, ({ id }) => id === connectorId),
      Option.getOrUndefined,
    ),
    complete,
  };
};
