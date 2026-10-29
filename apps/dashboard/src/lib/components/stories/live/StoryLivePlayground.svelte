<script lang="ts">
  import type { Snippet } from "svelte";
  import type { LiveScenario } from "./storyLiveFixtures";
  import type { LiveMemoScenario } from "./storyLiveMemoFixtures";
  import { cn, setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideStoryDocumentReadiness } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { liveStoryViews } from "./storyLiveStoryZero";

  interface Props {
    scenario: LiveScenario;
    deletedMessageIds?: ReadonlyArray<string>;
    memo?: LiveMemoScenario;
    readiness?: boolean;
    width?: string;
    children: Snippet;
  }

  const {
    scenario,
    deletedMessageIds = [],
    memo = "ready",
    readiness = false,
    width = "42rem",
    children,
  }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const views = liveStoryViews(untrack(() => ({ scenario, deletedMessageIds, memo })));
  const documentReadiness = untrack(() => readiness) ? provideStoryDocumentReadiness() : undefined;

  const hidden = $derived(documentReadiness !== undefined && !documentReadiness.revealed);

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
  setStoryZero(views, async () => undefined);
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <div class="min-h-dvh bg-background px-6 py-8 text-foreground">
      <div
        class={cn("mx-auto flex flex-col gap-6", hidden && "invisible")}
        style:max-width={width}
        data-story-document-revealed={hidden ? undefined : ""}
      >
        {@render children()}
      </div>
    </div>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
