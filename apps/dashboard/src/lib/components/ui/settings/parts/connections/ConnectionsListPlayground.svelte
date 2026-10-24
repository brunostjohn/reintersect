<script module lang="ts">
  import type { Connection } from "@reintersect/backend/schema";
  import type { MyMcpConnectionsResult, WorkspaceMcpConnectorsResult } from "@reintersect/zero";

  export type StoryLoad<T> = "loading" | "error" | T;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { ProactiveReadGrant } from "./proactiveReads";
  import {
    ConnectionError,
    ConnectionsRPC,
    ConnectionUpstreamCause,
    McpConnectorsRPC,
  } from "@reintersect/backend/client";
  import { SetProactiveReadArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Effect, Schema } from "effect";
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
    proactiveReads?: StoryLoad<readonly ProactiveReadGrant[]>;
  }

  const {
    children,
    composio,
    mcpConnections,
    mcpConnectors = [],
    proactiveReads = [],
  }: Props = $props();

  const decodeGrant = Schema.decodeUnknownSync(SetProactiveReadArgsSchema);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const pace = new Pace("instant");

  let mcpRows = $state(untrack(() => mcpConnections));
  let grants = $state(untrack(() => proactiveReads));

  const complete = (current: unknown) => ({ current, details: COMPLETE });

  const mcpView = () => {
    if (mcpRows === "loading") return { current: undefined, details: UNKNOWN };
    if (mcpRows === "error") return { current: undefined, details: ERRORED };

    return complete(mcpRows);
  };

  const grantsView = () => {
    if (grants === "loading") return { current: [], details: UNKNOWN };
    if (grants === "error") return { current: [], details: ERRORED };

    return complete(grants);
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "mcpConnections.mine") return mcpView();
    if (queryName === "proactiveReads.mine") return grantsView();
    if (queryName === "mcpConnectors.workspace") return complete(mcpConnectors);
    if (queryName === "integrations.integrationConnections") return complete([]);

    return complete(undefined);
  };

  const applyGrant = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName !== "proactiveRead.set" || grants === "loading" || grants === "error") return;

    const grant = decodeGrant(args);

    grants = [
      ...Array.filter(grants, ({ source, key }) => source !== grant.source || key !== grant.key),
      grant,
    ];
  };

  const mutate = (mutation: StoryZeroMutation) => {
    applyGrant(mutation);

    return Promise.resolve();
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
  setStoryZero(viewFor, mutate);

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
