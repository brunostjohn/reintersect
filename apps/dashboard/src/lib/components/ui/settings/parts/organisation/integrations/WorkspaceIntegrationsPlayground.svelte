<script lang="ts">
  import type { WorkspaceGranolaFolder, WorkspaceLinearTeam } from "@reintersect/effect/schema";
  import type {
    MyMcpConnectionsResult,
    WorkspaceAppInstallsResult,
    WorkspaceMcpConnectorsResult,
  } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type {
    ConnectorImportRow,
    WorkspaceGithubRepository,
  } from "$lib/components/ui/settings/parts/circle/connectorRows";
  import type {
    WorkspaceIntegrationCircleLinkRow,
    WorkspaceIntegrationQueryRow,
    WorkspaceIntegrationWorkspaceLinkRow,
  } from "./types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    githubRepositoriesQueryOptions,
    granolaFoldersQueryOptions,
    linearTeamsQueryOptions,
  } from "$lib/components/ui/settings/parts/circle/connectorQueries";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { linearEmojiQueryKey } from "./useLinearEmoji.svelte";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };
  const ACTIVE_SUBSCRIPTION = { id: "subscription-story", status: "active" };

  type StoryQueryState = "loading" | "error";

  interface StoryCircle {
    readonly team: { readonly id: string; readonly name: string; readonly emoji: string };
  }

  interface Props {
    children: Snippet;
    integrations?: readonly WorkspaceIntegrationQueryRow[];
    workspaceLinks?: readonly WorkspaceIntegrationWorkspaceLinkRow[];
    circleLinks?: readonly WorkspaceIntegrationCircleLinkRow[];
    imports?: readonly ConnectorImportRow[];
    circles?: readonly StoryCircle[];
    teams?: readonly WorkspaceLinearTeam[];
    repositories?: readonly WorkspaceGithubRepository[];
    folders?: readonly WorkspaceGranolaFolder[];
    paid?: boolean;
    loading?: boolean;
    appInstalls?: WorkspaceAppInstallsResult;
    mcpConnectors?: WorkspaceMcpConnectorsResult;
    mcpConnections?: MyMcpConnectionsResult;
    queryStates?: Readonly<Record<string, StoryQueryState>>;
  }

  const {
    children,
    integrations = [],
    workspaceLinks = [],
    circleLinks = [],
    imports = [],
    circles = [],
    teams = [],
    repositories = [],
    folders = [],
    paid = false,
    loading = false,
    appInstalls = [],
    mcpConnectors = [],
    mcpConnections = [],
    queryStates = {},
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { orgId } = STORY_ZERO_SESSION;

  const detailsFor = (queryName: string | undefined) => {
    const state = queryName === undefined ? undefined : queryStates[queryName];

    if (state === "error") return STORY_ERRORED;
    if (loading || state === "loading") return STORY_UNKNOWN;

    return STORY_COMPLETE;
  };

  const argProvider = (args: unknown) => {
    if (typeof args !== "object" || args === null || !("provider" in args)) return null;

    return String(args.provider);
  };

  const rowsFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "orgs.subscriptions") return paid ? ACTIVE_SUBSCRIPTION : undefined;
    if (loading) return [];
    if (queryName !== undefined && queryStates[queryName] !== undefined) return [];
    if (queryName === "appInstalls.workspace") return appInstalls;
    if (queryName === "mcpConnectors.workspace") return mcpConnectors;
    if (queryName === "mcpConnections.mine") return mcpConnections;
    if (queryName === "integrations.workspaceIntegrations") return integrations;
    if (queryName === "integrations.workspaceLinks") return workspaceLinks;
    if (queryName === "integrations.workspaceConnectorImports") return imports;
    if (queryName === "circles.myCircles") return circles;
    if (queryName !== "integrations.providerCircleLinks") return [];

    const provider = argProvider(args);

    return circleLinks.filter((link) => link.provider === provider);
  };

  untrack(() => {
    queryClient.setQueryData(linearTeamsQueryOptions({ orgId, enabled: true }).queryKey, { teams });
    queryClient.setQueryData(githubRepositoriesQueryOptions({ orgId, enabled: true }).queryKey, {
      repositories,
    });
    queryClient.setQueryData(granolaFoldersQueryOptions({ orgId, enabled: true }).queryKey, {
      folders,
      cached: false,
    });
    queryClient.setQueryData(linearEmojiQueryKey(orgId), { present: true });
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
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    mutate: () => ({ client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) }),
    mutateRaw: () => ({ client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) }),
    // biome-ignore lint/complexity/useMaxParams: matches Zero's materialize signature
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return rowsFor(queryName, args);
      },
      get details() {
        return detailsFor(queryName);
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-screen bg-background text-foreground">
    {@render children()}
  </div>
</QueryClientProvider>
