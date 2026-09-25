<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { getContext, setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const queryClient = new QueryClient();

  setContext<AuthContext>(AUTH_CTX_KEY, {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
    meilisearchToken: undefined,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setIsPhoneContext();
  provideCircleActivityVisit();
  provideCircleFeedPageSize();
  setStoryZero(() => ({ current: undefined, details: COMPLETE }));

  const storyZero = getContext<object>(ZERO_CONTEXT_KEY);

  setContext(ZERO_CONTEXT_KEY, {
    ...storyZero,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="flex max-w-2xl flex-col bg-background p-6 text-foreground">
    {@render children()}
  </main>
</QueryClientProvider>
