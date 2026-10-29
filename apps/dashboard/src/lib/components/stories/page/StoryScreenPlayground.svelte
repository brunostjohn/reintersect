<script lang="ts">
  import type { StoryGateLabel } from "@reintersect/tiptap-svelte";
  import type { Snippet } from "svelte";
  import type { StoryScreenViewsOptions } from "./storyScreenStoryZero";
  import { setCustomEmojiAdapter, setStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { settledQuery } from "@reintersect/tiptap-svelte/adapters";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { makeStoryCustomEmojiStore } from "$lib/customEmoji/storyCustomEmoji";
  import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import {
    SCREEN_CIRCLE_GATE,
    SCREEN_GATE_LABEL,
    SCREEN_STORY_ID,
    SCREEN_WORKSPACE_NAME,
  } from "./storyScreenFixtures";
  import { storyScreenViews } from "./storyScreenStoryZero";

  interface Props extends StoryScreenViewsOptions {
    children: Snippet;
    width?: string;
  }

  const { children, width = "76rem", ...options }: Props = $props();

  const LABELS: Readonly<Record<string, StoryGateLabel>> = {
    [SCREEN_CIRCLE_GATE]: SCREEN_GATE_LABEL,
  };

  const appShell = setAppShellContext();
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
  setStoryZero(storyScreenViews(untrack(() => options)), async () => undefined);
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles: [] })));
  setStoryEditorAdapter({
    storyId: SCREEN_STORY_ID,
    audienceLabel: SCREEN_WORKSPACE_NAME,
    useGateLabel: (gate) => settledQuery(LABELS[gate()]),
    agentNoun: AGENT_NOUN_FORMS.agent,
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main
      bind:this={appShell.mainContent}
      class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground [scrollbar-gutter:stable]"
    >
      <div style:max-width={width} class="mx-auto">
        {@render children()}
      </div>
    </main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
