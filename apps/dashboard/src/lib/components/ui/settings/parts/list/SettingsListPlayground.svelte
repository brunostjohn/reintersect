<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    StoryZeroMutation,
    StoryZeroSession,
    StoryZeroView,
  } from "$lib/components/agents/storyZero";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { NuqsCustomAdapter } from "nuqs-svelte/adapters/custom";
  import { setContext, untrack } from "svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { setPresenceContext } from "$lib/presence";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";

  interface Props {
    children: Snippet;
    viewFor: (queryName: string | undefined, args: unknown) => StoryZeroView | undefined;
    params?: Readonly<Record<string, string>>;
    onlineMemberIds?: ReadonlyArray<string>;
    mutate?: (mutation: StoryZeroMutation) => Promise<void>;
    session?: Partial<StoryZeroSession>;
  }

  const {
    children,
    viewFor,
    params = {},
    onlineMemberIds = [],
    mutate = async () => undefined,
    session = {},
  }: Props = $props();

  const appShell = setAppShellContext();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const search = new SvelteURLSearchParams(untrack(() => params));
  const online = new Set(untrack(() => onlineMemberIds));
  const storySession = { ...STORY_ZERO_SESSION, ...untrack(() => session) };

  const adapter = {
    searchParams: () => search,
    getSearchParamsSnapshot: () => new URLSearchParams(search),
    updateUrl: (next: URLSearchParams) => {
      for (const key of [...search.keys()]) search.delete(key);
      for (const [key, value] of next) search.append(key, value);
    },
  };

  setIsPhoneContext();
  setPresenceContext({ isOnline: (memberId) => online.has(memberId) });
  setContext(AUTH_CTX_KEY, {
    ...storySession,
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
    (queryName, args) => viewFor(queryName, args) ?? { current: undefined, details: COMPLETE },
    (mutation) => mutate(mutation),
    storySession,
  );
</script>

<NuqsCustomAdapter {adapter}>
  <QueryClientProvider client={queryClient}>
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
