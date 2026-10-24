<script lang="ts">
  import type { Snippet } from "svelte";
  import { ModelRPC } from "@reintersect/backend/client";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onDestroy, setContext, untrack } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { STORY_MODELS } from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import { availableModelsQueryOptions } from "$lib/components/agents/composer/modelQueries";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_WORKSPACE_NOTES,
    storyCreatedAtPage,
  } from "$lib/components/circleAgentNotepad/notepadStoryFixtures";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import { STORY_POOL_WORKSPACE, storyPoolAccounts } from "./storyPool";

  interface Props {
    children: Snippet;
    load?: "ready" | "loading";
    pool?: "usable" | "missing";
    role?: "admin" | "member";
  }

  const { children, load = "ready", pool = "usable", role = "admin" }: Props = $props();

  const accounts = storyPoolAccounts(Date.now());

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });

  const pace = new Pace("instant");

  const views = untrack(
    () =>
      new Map<string, unknown>([
        ["ai.modelProviders", [accounts.myMax, accounts.myCodex]],
        ["modelPool.workspaceAccounts", [accounts.opsTeam, accounts.codexBusiness]],
        ["modelPool.shares", []],
        ["orgs.agentChatAutoShareCircles", []],
        [
          "modelPool.status",
          {
            organizationId: STORY_ZERO_SESSION.orgId,
            claudeUsable: pool === "usable",
            codexUsable: false,
          },
        ],
        ["orgs.current", { id: STORY_ZERO_SESSION.orgId, name: STORY_POOL_WORKSPACE }],
        [
          "orgs.agentChatAutoShare",
          { id: STORY_ZERO_SESSION.orgId, agentChatAutoShareTeamId: null },
        ],
        [
          "orgs.circleAgentModels",
          { id: STORY_ZERO_SESSION.orgId, circleAgentProvider: null, circleAgentModels: [] },
        ],
        [
          "people.meMember",
          { id: STORY_ZERO_SESSION.memberId, role, agentInitiationsEnabled: true },
        ],
      ]),
  );

  const appShell = setAppShellContext();

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (load === "loading") return { current: undefined, details: UNKNOWN };
    if (queryName === "circleAgentNotepad.workspaceNotesPage") {
      return { current: storyCreatedAtPage(STORY_WORKSPACE_NOTES, args), details: COMPLETE };
    }

    return {
      current: queryName === undefined ? undefined : views.get(queryName),
      details: COMPLETE,
    };
  };

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/model": rpcRoute(ModelRPC)({
        RefreshAccountUsage: () => Effect.succeed({ refreshed: 0 }),
      }),
    },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  queryClient.setQueryData(availableModelsQueryOptions(STORY_ZERO_SESSION.userId).queryKey, {
    models: STORY_MODELS,
    availableVendors: { AnthropicClaudeCode: true, OpenAICodex: true },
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
  setStoryZero(viewFor, () => Promise.resolve());

  onDestroy(() => {
    uninstall();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main
      bind:this={appShell.mainContent}
      class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground"
    >
      {@render children()}
    </main>
  </Tooltip.Provider>
  <Toaster position="bottom-center" />
</QueryClientProvider>
