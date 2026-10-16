import type {
  Connection,
  ConnectionScope,
  ConnectionStatus,
  IntegrationProviderValue,
} from "@reintersect/backend/schema";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { integrationProviderLabel, integrationToolkitSlug } from "@reintersect/effect/schema";
import { Array, Order, pipe } from "effect";
import { presentConnectionReason, presentToolkit } from "./providerPresentation";

const UNLINKED_TOOLS_REASON = m.connections_unlinked_tools_reason();

type IntegrationConnectionRow = QueryResultType<
  typeof queries.integrations.integrationConnections
>[number];

type WorkspaceIntegrationQueryRow = QueryResultType<
  typeof queries.integrations.workspaceIntegrations
>[number];

export interface OwnedConnectionRow extends Connection {
  readonly ownedProvider: IntegrationProviderValue;
}

export type OwnedConnectionSource = Pick<
  IntegrationConnectionRow,
  "id" | "provider" | "composioConnectedAccountId" | "refreshFailedAt" | "createdAt"
>;

export const connectionOrder = Order.combine(
  Order.reverse(Order.mapInput(Order.string, ({ createdAt }: Connection) => createdAt)),
  Order.mapInput(Order.string, ({ toolkitName }: Connection) => toolkitName),
);

const toOwnedConnection = (row: OwnedConnectionSource): OwnedConnectionRow => ({
  id: row.id,
  ownedProvider: row.provider,
  toolkitSlug: integrationToolkitSlug(row.provider),
  toolkitName: integrationProviderLabel(row.provider),
  status: row.refreshFailedAt == null ? "ACTIVE" : "EXPIRED",
  statusReason: row.composioConnectedAccountId == null ? UNLINKED_TOOLS_REASON : null,
  isDisabled: false,
  createdAt: new Date(row.createdAt).toISOString(),
});

export const toOwnedConnections = (rows: ReadonlyArray<OwnedConnectionSource>) =>
  Array.map(rows, toOwnedConnection);

export const isOwnedConnection = (connection: Connection): connection is OwnedConnectionRow =>
  "ownedProvider" in connection;

export interface WorkspaceIntegrationConnectionRow extends Connection {
  readonly workspaceProvider: IntegrationProviderValue;
}

export type WorkspaceIntegrationSource = Pick<
  WorkspaceIntegrationQueryRow,
  "id" | "provider" | "status" | "refreshFailedAt" | "createdAt"
>;

const workspaceIntegrationStatusOf = (source: WorkspaceIntegrationSource): ConnectionStatus => {
  if (source.status === "Revoked") return "REVOKED";
  if (source.status === "Suspended") return "INACTIVE";
  if (source.refreshFailedAt != null) return "EXPIRED";

  return "ACTIVE";
};

const toWorkspaceIntegrationConnection = (
  source: WorkspaceIntegrationSource,
): WorkspaceIntegrationConnectionRow => ({
  id: `workspace-integration-${source.id}`,
  workspaceProvider: source.provider,
  toolkitSlug: integrationToolkitSlug(source.provider),
  toolkitName: integrationProviderLabel(source.provider),
  status: workspaceIntegrationStatusOf(source),
  statusReason: null,
  isDisabled: false,
  createdAt: new Date(source.createdAt).toISOString(),
  scope: "workspace",
});

export const toWorkspaceIntegrationConnections = (
  rows: ReadonlyArray<WorkspaceIntegrationSource>,
) => Array.map(rows, toWorkspaceIntegrationConnection);

export const isWorkspaceIntegrationConnection = (
  connection: Connection,
): connection is WorkspaceIntegrationConnectionRow => "workspaceProvider" in connection;

export const connectionsInScope = (rows: ReadonlyArray<Connection>, scope: ConnectionScope) =>
  Array.filter(rows, (connection) =>
    scope === "workspace" ? connection.scope === "workspace" : connection.scope !== "workspace",
  );

export interface MergeConnectionsOptions {
  readonly composio: ReadonlyArray<Connection>;
  readonly owned: ReadonlyArray<OwnedConnectionRow>;
  readonly workspaceIntegrations: ReadonlyArray<WorkspaceIntegrationConnectionRow>;
}

export const mergeConnections = ({
  composio,
  owned,
  workspaceIntegrations,
}: MergeConnectionsOptions) => {
  const ownedSlugs = new Set(Array.map(owned, ({ toolkitSlug }) => toolkitSlug));
  const workspaceIntegrationSlugs = new Set(
    Array.map(workspaceIntegrations, ({ toolkitSlug }) => toolkitSlug),
  );

  const mirrorsAnOwnedRow = (connection: Connection) =>
    connection.scope === "workspace"
      ? workspaceIntegrationSlugs.has(connection.toolkitSlug)
      : ownedSlugs.has(connection.toolkitSlug);

  return pipe(
    composio,
    Array.filter((connection) => !mirrorsAnOwnedRow(connection)),
    Array.map((connection) => ({
      ...connection,
      toolkitName: presentToolkit({
        slug: connection.toolkitSlug,
        name: connection.toolkitName,
      }).name,
      statusReason: presentConnectionReason(connection.statusReason),
    })),
    Array.appendAll(owned),
    Array.appendAll(workspaceIntegrations),
    Array.sort(connectionOrder),
  );
};
