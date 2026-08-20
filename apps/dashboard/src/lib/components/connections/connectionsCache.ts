import type { Connection, ConnectionStatus } from "@reintersect/backend/schema";
import type { QueryClient } from "@tanstack/svelte-query";
import { Array } from "effect";

interface ConnectionSeed {
  readonly connectedAccountId: string;
  readonly toolkitSlug: string;
  readonly toolkitName: string;
  readonly status: ConnectionStatus;
}

type ConnectionList = readonly Connection[];

export const seedConnection = (
  queryClient: QueryClient,
  key: readonly unknown[],
  { connectedAccountId, toolkitSlug, toolkitName, status }: ConnectionSeed,
) => {
  queryClient.setQueryData<ConnectionList>(key, (current) => {
    const existing = current ?? [];

    if (existing.some(({ id }) => id === connectedAccountId)) return existing;

    return Array.append(existing, {
      id: connectedAccountId,
      toolkitSlug,
      toolkitName,
      status,
      statusReason: null,
      isDisabled: false,
      createdAt: new Date().toISOString(),
    });
  });
};

export const patchConnectionStatus = (
  queryClient: QueryClient,
  key: readonly unknown[],
  connectedAccountId: string,
  status: ConnectionStatus,
) => {
  queryClient.setQueryData<ConnectionList>(key, (current) =>
    Array.map(current ?? [], (connection) =>
      connection.id === connectedAccountId ? { ...connection, status } : connection,
    ),
  );
};

export const dropConnection = (
  queryClient: QueryClient,
  key: readonly unknown[],
  connectedAccountId: string,
) => {
  queryClient.setQueryData<ConnectionList>(key, (current) =>
    Array.filter(current ?? [], ({ id }) => id !== connectedAccountId),
  );
};
