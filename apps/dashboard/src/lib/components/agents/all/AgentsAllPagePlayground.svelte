<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryRows } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
  import type { AgentConversationRow } from "./types";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { NuqsCustomAdapter } from "nuqs-svelte/adapters/custom";
  import { setContext } from "svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { agentConversationStoryViews } from "./agentsAllStoryZero";

  interface Props {
    children: Snippet;
    rows?: StoryRows<AgentConversationRow>;
    pinnedIds?: ReadonlyArray<string>;
  }

  const { children, rows = "loading", pinnedIds = [] }: Props = $props();

  const appShell = setAppShellContext();
  const views = $derived(agentConversationStoryViews(rows, pinnedIds));
  const search = new SvelteURLSearchParams();

  const adapter = {
    searchParams: () => search,
    getSearchParamsSnapshot: () => new URLSearchParams(search),
    updateUrl: (next: URLSearchParams) => {
      for (const key of [...search.keys()]) search.delete(key);
      for (const [key, value] of next) search.append(key, value);
    },
  };

  setIsPhoneContext();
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
  setStoryZero(
    (queryName, args) => views(queryName, args),
    async () => undefined,
  );
</script>

<NuqsCustomAdapter {adapter}>
  <QueryClientProvider client={new QueryClient()}>
    <Tooltip.Provider delayDuration={700}>
      <main
        bind:this={appShell.mainContent}
        class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground [scrollbar-gutter:stable]"
      >
        {@render children()}
      </main>
    </Tooltip.Provider>
    <Toaster />
  </QueryClientProvider>
</NuqsCustomAdapter>
