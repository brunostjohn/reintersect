<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { SearchCategory } from "$lib/search/types";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { getContext, onMount, setContext, untrack } from "svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { providePendingSendContext } from "$lib/components/agents/hooks/pendingSendContext.svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    provideIntegrationInstalledApps,
    zeroIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { MEILISEARCH_URL } from "$lib/constants";
  import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";
  import { paletteState } from "./paletteState.svelte";
  import {
    STORY_CIRCLES,
    STORY_HITS,
    STORY_PEOPLE,
    STORY_RECENT_SEARCHES,
    STORY_ZERO_AGENT_CHATS,
    STORY_ZERO_MENTION_POST,
    STORY_ZERO_POSTS,
  } from "./storyFixtures";

  type MeiliState = "pending" | "stale" | "error" | "empty" | "populated";

  interface Props {
    children: Snippet;
    query?: string;
    category?: SearchCategory;
    meili?: MeiliState;
    hits?: readonly unknown[];
    zeroRows?: boolean;
    recents?: boolean;
    hasModel?: boolean;
    decision?: unknown;
    appInstalls?: readonly unknown[];
  }

  const {
    children,
    query = "",
    category = "everything",
    meili = "populated",
    hits = STORY_HITS,
    zeroRows = true,
    recents = true,
    hasModel = true,
    decision,
    appInstalls = [],
  }: Props = $props();

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } },
  });

  queryClient.setQueryData(availableModelsQueryKey(SESSION.userId), {
    models: untrack(() => hasModel)
      ? [{ id: "story-model", provider: "anthropic", name: "Story model", reasoningEfforts: [] }]
      : [],
  });

  setContext<AuthContext>(AUTH_CTX_KEY, {
    ...SESSION,
    meilisearchToken: "palette-story-token",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setActiveCircleContext();
  providePendingSendContext();
  setMentionAdapter({ search: () => Promise.resolve([]) });

  const rowsFor = (queryName: string | undefined) => {
    if (queryName === "searches") return recents ? STORY_RECENT_SEARCHES : [];
    if (queryName === "people.myPeople") return STORY_PEOPLE;
    if (queryName === "circles.myCircles") return STORY_CIRCLES;
    if (queryName === "decisions.currentForPost") return decision;
    if (queryName === "appInstalls.workspace") return appInstalls;
    if (queryName === "appInstalls.mine") return [];
    if (queryName === "posts.reference" || queryName === "posts.thisPost") {
      return STORY_ZERO_MENTION_POST;
    }
    if (!zeroRows) return [];
    if (queryName === "posts.searchTitles") return STORY_ZERO_POSTS;
    if (queryName === "ai.searchConversations") return STORY_ZERO_AGENT_CHATS;
    if (queryName === "decisions.searchTitles") return [];

    return undefined;
  };

  setStoryZero((queryName) => {
    if (queryName === "people.meMember") {
      return { current: { id: SESSION.memberId, role: "owner" }, details: COMPLETE };
    }

    const current = rowsFor(queryName);

    return { current, details: current === undefined ? UNKNOWN : COMPLETE };
  });

  const storyZero = getContext<object>(ZERO_CONTEXT_KEY);

  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  provideIntegrationInstalledApps(zeroIntegrationInstalledApps());

  setContext(ZERO_CONTEXT_KEY, {
    ...storyZero,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
    mutateRaw: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
  });

  let answered = $state(0);

  const respond = () => {
    answered += 1;

    if (meili === "pending" || (meili === "stale" && answered > 1)) {
      return new Promise<Response>(() => undefined);
    }
    if (meili === "error") {
      return Promise.resolve(Response.json({ message: "Search unavailable" }, { status: 503 }));
    }

    return Promise.resolve(
      Response.json({
        hits: meili === "empty" ? [] : hits,
        processingTimeMs: 1,
        query,
      }),
    );
  };

  onMount(() => {
    const originalFetch = globalThis.fetch;

    const storyFetch = (input: URL | RequestInfo, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);

      return url === `${MEILISEARCH_URL}/multi-search` ? respond() : originalFetch(input, init);
    };

    globalThis.fetch = Object.assign(storyFetch, { preconnect: originalFetch.preconnect });

    paletteState.open = true;
    paletteState.setCategory(category);
    paletteState.query = query;

    return () => {
      paletteState.close();
      globalThis.fetch = originalFetch;
    };
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="h-svh bg-background text-foreground">
      {@render children()}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
