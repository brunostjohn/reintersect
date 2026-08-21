import type { McpConnection } from "#schema/index";
import { Array, Option, Order, Record } from "effect";

export interface McpConnectionSelection {
  readonly clientId: string;
  readonly clientName: string | null;
  readonly clientVersion: string | null;
  readonly lastUsedAt: Date | null;
  readonly createdAt: Date;
  readonly client: { readonly name: string; readonly icon: string | null };
}

export interface McpConnectionToken {
  readonly clientId: string;
  readonly refreshTokenExpiresAt: Date;
}

interface ToMcpConnectionsOptions {
  readonly now: number;
  readonly selections: ReadonlyArray<McpConnectionSelection>;
  readonly tokens: ReadonlyArray<McpConnectionToken>;
}

const latestExpiryByClient = (tokens: ReadonlyArray<McpConnectionToken>) =>
  Record.map(
    Array.groupBy(tokens, (token) => token.clientId),
    (group) =>
      Array.max(
        Array.map(group, (token) => token.refreshTokenExpiresAt.getTime()),
        Order.number,
      ),
  );

export const toMcpConnections = ({
  now,
  selections,
  tokens,
}: ToMcpConnectionsOptions): ReadonlyArray<McpConnection> => {
  const expiryByClient = latestExpiryByClient(tokens);

  return Array.map(selections, (selection) => ({
    clientId: selection.clientId,
    name: selection.client.name,
    icon: selection.client.icon,
    clientName: selection.clientName,
    clientVersion: selection.clientVersion,
    connectedAt: selection.createdAt,
    lastUsedAt: selection.lastUsedAt,
    status: Option.exists(
      Record.get(expiryByClient, selection.clientId),
      (expiresAt) => expiresAt > now,
    )
      ? "connected"
      : "expired",
  }));
};
