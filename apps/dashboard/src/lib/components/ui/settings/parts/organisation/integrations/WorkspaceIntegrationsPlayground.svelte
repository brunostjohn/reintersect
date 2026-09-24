<script lang="ts">
  import type { WorkspaceGranolaFolder, WorkspaceLinearTeam } from "@reintersect/effect/schema";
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
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { linearEmojiQueryKey } from "./useLinearEmoji.svelte";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };
  const ACTIVE_SUBSCRIPTION = { id: "subscription-story", status: "active" };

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
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { orgId } = STORY_ZERO_SESSION;

  const argProvider = (args: unknown) => {
    if (typeof args !== "object" || args === null || !("provider" in args)) return null;

    return String(args.provider);
  };

  const rowsFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "orgs.subscriptions") return paid ? ACTIVE_SUBSCRIPTION : undefined;
    if (loading) return [];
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
        return loading ? STORY_UNKNOWN : STORY_COMPLETE;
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
