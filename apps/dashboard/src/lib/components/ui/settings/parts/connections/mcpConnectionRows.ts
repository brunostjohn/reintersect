import type { Connection } from "@reintersect/backend/schema";
import type {
  MyMcpConnection,
  WorkspaceMcpConnector,
} from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/types";
import type { MyMcpConnectionRow } from "./types";
import { Array, Option } from "effect";
import { connectionOrder } from "$lib/components/connections/ownedConnections";
import {
  hostOf,
  mcpConnectionStateOf,
} from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/mcpServerStatus";

const MCP_ROW_ID_PREFIX = "mcp-connection-";

type McpConnectorSource = Pick<
  WorkspaceMcpConnector,
  "slug" | "name" | "url" | "appId" | "status" | "registrationMode"
>;

type McpConnectionSource = Pick<
  MyMcpConnection,
  "id" | "connectorId" | "refreshFailedAt" | "createdAt"
> & { readonly connector?: McpConnectorSource };

type McpConnectorIconSource = Pick<WorkspaceMcpConnector, "id"> & {
  readonly app?: { readonly iconAssetId: string | null };
};

export interface MyMcpConnectionRowsOptions {
  readonly connections: ReadonlyArray<McpConnectionSource>;
  readonly connectors: ReadonlyArray<McpConnectorIconSource>;
}

export const toMyMcpConnectionRows = ({ connections, connectors }: MyMcpConnectionRowsOptions) =>
  Array.filterMap(connections, (connection) =>
    Option.map(Option.fromNullable(connection.connector), (connector): MyMcpConnectionRow => {
      const expired = mcpConnectionStateOf(connection) === "expired";

      return {
        id: `${MCP_ROW_ID_PREFIX}${connection.id}`,
        mcpConnectorId: connection.connectorId,
        toolkitSlug: connector.slug,
        toolkitName: connector.name,
        status: expired ? "EXPIRED" : "ACTIVE",
        statusReason: null,
        isDisabled: false,
        createdAt: new Date(connection.createdAt).toISOString(),
        appId: connector.appId,
        iconAssetId: Array.findFirst(connectors, ({ id }) => id === connection.connectorId).pipe(
          Option.flatMapNullable(({ app }) => app?.iconAssetId),
          Option.getOrNull,
        ),
        host: hostOf(connector.url),
        reconnectable:
          expired &&
          connector.status !== "Disabled" &&
          connector.registrationMode !== "ReintersectAuth",
      };
    }),
  );

export const isMcpConnection = (connection: Connection): connection is MyMcpConnectionRow =>
  "mcpConnectorId" in connection;

export const withMcpConnections = (
  connections: ReadonlyArray<Connection>,
  mcpConnections: ReadonlyArray<MyMcpConnectionRow>,
) => Array.sort(Array.appendAll(connections, mcpConnections), connectionOrder);
