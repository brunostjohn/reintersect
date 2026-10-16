<script module lang="ts">
  import type { Connection } from "@reintersect/backend/schema";
  import type { MyMcpConnectionsResult, WorkspaceMcpConnectorsResult } from "@reintersect/zero";

  export type StoryLoad<T> = "loading" | "error" | T;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    ConnectionError,
    ConnectionsRPC,
    ConnectionUpstreamCause,
    McpConnectorsRPC,
  } from "@reintersect/backend/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Effect } from "effect";
  import { onDestroy, setContext, untrack } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";

  interface Props {
    children: Snippet;
    composio: StoryLoad<readonly Connection[]>;
    mcpConnections: StoryLoad<MyMcpConnectionsResult>;
    mcpConnectors?: WorkspaceMcpConnectorsResult;
  }

  const { children, composio, mcpConnections, mcpConnectors = [] }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pace = new Pace("instant");

  let mcpRows = $state(untrack(() => mcpConnections));

  const complete = (current: unknown) => ({ current, details: COMPLETE });

  const mcpView = () => {
    if (mcpRows === "loading") return { current: undefined, details: UNKNOWN };
    if (mcpRows === "error") return { current: undefined, details: ERRORED };

    return complete(mcpRows);
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "mcpConnections.mine") return mcpView();
    if (queryName === "mcpConnectors.workspace") return complete(mcpConnectors);
    if (queryName === "integrations.integrationConnections") return complete([]);

    return complete(undefined);
  };

  const listConnections = () => {
    if (composio === "loading") return Effect.never;
    if (composio === "error") {
      return Effect.fail(
        new ConnectionError({
          message: "The connections service is unavailable",
          cause: new ConnectionUpstreamCause({ operation: "listConnections" }),
        }),
      );
    }

    return Effect.succeed(composio);
  };

  const disconnect = (connectorId: string) =>
    Effect.sync(() => {
      if (mcpRows === "loading" || mcpRows === "error") return;

      mcpRows = Array.filter(mcpRows, (row) => row.connectorId !== connectorId);
    });

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/connections": rpcRoute(ConnectionsRPC)({ ListConnections: listConnections }),
      "/rpc/mcp-connectors": rpcRoute(McpConnectorsRPC)({
        DisconnectMcpConnection: ({ connectorId }) => disconnect(connectorId),
      }),
    },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setStoryZero(viewFor);

  onDestroy(() => {
    uninstall();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    {@render children()}
  </main>
  <Toaster position="bottom-center" />
</QueryClientProvider>
