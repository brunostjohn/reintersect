import type { MyMcpConnectionRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { createMutation } from "@tanstack/svelte-query";
import { Array, Effect, Option } from "effect";
import { toast } from "svelte-sonner";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import { mcpConnectLandingOf, withoutMcpConnectParams } from "$lib/components/apps/mcpConnect";
import { useZeroQuery } from "$lib/components/zero";
import { eq, McpConnectorsRPCClient } from "$lib/effect";
import { toMyMcpConnectionRows } from "./mcpConnectionRows";

class MyMcpConnectionsStore {
  #connections;
  #connectors;
  #disconnect;
  #rows;
  #landingShown = $state(false);

  constructor(enabled: () => boolean) {
    this.#connections = useZeroQuery(() =>
      enabled() ? queries.mcpConnections.mine({}) : undefined,
    );

    const needsLogos = $derived(
      Array.some(this.#connections.current ?? [], ({ connector }) => connector?.appId != null),
    );

    this.#connectors = useZeroQuery(() =>
      needsLogos ? queries.mcpConnectors.workspace({}) : undefined,
    );
    this.#disconnect = createMutation(() =>
      eq.mutationOptions({
        mutationFn: Effect.fnUntraced(function* (connection: MyMcpConnectionRow) {
          const client = yield* McpConnectorsRPCClient;

          yield* client.DisconnectMcpConnection({ connectorId: connection.mcpConnectorId });
        }),
        onError: (_error: unknown, connection: MyMcpConnectionRow) =>
          toast.error(m.mcp_connectors_disconnect_failed({ name: connection.toolkitName })),
      }),
    );

    const disconnectedId = $derived(
      this.#disconnect.isPending || this.#disconnect.isSuccess
        ? this.#disconnect.variables?.id
        : undefined,
    );

    this.#rows = $derived(
      Array.filter(
        toMyMcpConnectionRows({
          connections: this.#connections.current ?? [],
          connectors: this.#connectors.current ?? [],
        }),
        ({ id }) => id !== disconnectedId,
      ),
    );

    $effect(() => {
      if (this.#landingShown) return;

      const landed = Array.findFirst(this.#rows, (row) =>
        Option.map(mcpConnectLandingOf(page.url.searchParams, row.mcpConnectorId), (outcome) => ({
          outcome,
          toolkit: row.toolkitName,
        })),
      );

      if (Option.isNone(landed)) return;

      const { toolkit } = landed.value;

      this.#landingShown = true;

      if (landed.value.outcome.kind !== "connected") {
        toast.error(m.settings_agents_connectors_reconnect_failed({ toolkit }));
      }

      replaceState(withoutMcpConnectParams(page.url), page.state);
    });
  }

  get rows() {
    return this.#rows;
  }

  get loading() {
    return this.#connections.loading;
  }

  get failed() {
    return this.#connections.error !== undefined;
  }

  refetch() {
    this.#connections.refetch();
  }

  disconnect(connection: MyMcpConnectionRow) {
    this.#disconnect.mutate(connection);
  }
}

export const useMyMcpConnections = (enabled: () => boolean) => new MyMcpConnectionsStore(enabled);
