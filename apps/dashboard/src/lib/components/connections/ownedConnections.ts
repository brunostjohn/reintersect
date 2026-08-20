import type { Connection, IntegrationProviderValue } from "@reintersect/backend/schema";
import { integrationProviderLabel, integrationToolkitSlug } from "@reintersect/effect/schema";
import { Array, Order, pipe } from "effect";

const UNLINKED_TOOLS_REASON = "Connected, but its tools are still finishing setup";

export interface OwnedConnectionRow extends Connection {
  readonly ownedProvider: IntegrationProviderValue;
}

export interface OwnedConnectionSource {
  readonly id: string;
  readonly provider: IntegrationProviderValue;
  readonly composioConnectedAccountId?: string | null;
  readonly refreshFailedAt?: number | null;
  readonly createdAt: number;
}

const connectionOrder = Order.combine(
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

export const mergeConnections = (
  composio: ReadonlyArray<Connection>,
  owned: ReadonlyArray<OwnedConnectionRow>,
) => {
  const ownedSlugs = new Set(Array.map(owned, ({ toolkitSlug }) => toolkitSlug));

  return pipe(
    composio,
    Array.filter(({ toolkitSlug }) => !ownedSlugs.has(toolkitSlug)),
    Array.appendAll(owned),
    Array.sort(connectionOrder),
  );
};
