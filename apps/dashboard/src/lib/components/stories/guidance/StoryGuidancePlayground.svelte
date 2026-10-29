<script lang="ts">
  import type { StoryGateLabel } from "@reintersect/tiptap-svelte";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryGuidanceFailure } from "./storyGuidanceChangeFixtures";
  import type { StoryGuidanceReads } from "./storyGuidanceFixtures";
  import { m } from "@reintersect/copy/messages";
  import { setStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { settledQuery } from "@reintersect/tiptap-svelte/adapters";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    SCREEN_CIRCLE_GATE,
    SCREEN_GATE_LABEL,
    SCREEN_STORY_ID,
    SCREEN_WORKSPACE_NAME,
  } from "$lib/components/stories/page/storyScreenFixtures";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { AGENT_NOUN_FORMS } from "$lib/preferences/agentNoun.svelte";
  import StoryGuidanceSheet from "./StoryGuidanceSheet.svelte";
  import { applyGuidanceChange, guidanceFailure } from "./storyGuidanceChangeFixtures";
  import { storyGuidanceViews } from "./storyGuidanceFixtures";

  interface Props {
    reads: StoryGuidanceReads;
    fail?: StoryGuidanceFailure;
  }

  const { reads, fail }: Props = $props();

  const LABELS: Readonly<Record<string, StoryGateLabel>> = {
    [SCREEN_CIRCLE_GATE]: SCREEN_GATE_LABEL,
  };

  let open = $state(true);
  let current = $state.raw<StoryGuidanceReads>(untrack(() => reads));

  const applyChange = (mutation: StoryZeroMutation) => {
    const failure = guidanceFailure({ fail, mutatorName: mutation.mutatorName });

    if (failure !== undefined) return Promise.reject(failure);

    current = applyGuidanceChange({ reads: current, ...mutation });

    return Promise.resolve();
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
    storyGuidanceViews(() => current),
    applyChange,
  );
  setStoryEditorAdapter({
    storyId: SCREEN_STORY_ID,
    audienceLabel: SCREEN_WORKSPACE_NAME,
    useGateLabel: (gate) => settledQuery(LABELS[gate()]),
    agentNoun: AGENT_NOUN_FORMS.agent,
  });
</script>

<Tooltip.Provider delayDuration={700}>
  <main class="flex h-dvh items-start justify-center bg-background p-8 text-foreground">
    <button
      type="button"
      class="rounded-md border border-border/70 px-3 py-1.5 text-[13px] text-foreground/80 hover:bg-muted/60"
      onclick={() => (open = true)}
    >
      {m.stories_page_guidance()}
    </button>
    <StoryGuidanceSheet bind:open storyId={SCREEN_STORY_ID} />
  </main>
</Tooltip.Provider>
<Toaster />
