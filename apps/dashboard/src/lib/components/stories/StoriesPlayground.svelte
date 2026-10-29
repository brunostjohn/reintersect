<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { StoryRows } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
  import type { StoriesStoryBrief, StoriesStoryPeople } from "./storiesStoryZero";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { storiesStoryViews } from "./storiesStoryZero";

  interface Props {
    children: Snippet;
    rows?: StoryRows<StoryPageRow>;
    brief?: StoriesStoryBrief;
    people?: Exclude<StoriesStoryPeople, "pending"> | "delayed";
    width?: string;
  }

  const PEOPLE_DELAY_MS = 1200;

  const { children, rows = "loading", brief = "none", people = "ready", width }: Props = $props();

  let peopleNow = $state<StoriesStoryPeople>(
    untrack(() => (people === "delayed" ? "pending" : people)),
  );

  const appShell = setAppShellContext();
  const views = $derived(storiesStoryViews({ rows, brief, people: () => peopleNow }));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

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

  $effect(() => {
    if (people !== "delayed") return;

    const timer = setTimeout(() => {
      peopleNow = "ready";
    }, PEOPLE_DELAY_MS);

    return () => clearTimeout(timer);
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main
      bind:this={appShell.mainContent}
      class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground [scrollbar-gutter:stable]"
    >
      <div style:max-width={width} class="mx-auto h-full">
        {@render children()}
      </div>
    </main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
