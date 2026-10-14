<script module lang="ts">
  export type ActivityStory =
    | "conversation"
    | "approval"
    | "dm"
    | "keys"
    | "worthKnowing"
    | "empty"
    | "phoneList"
    | "phonePushed";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ActivityItem, ActivitySurfaceSetup, LabStatus } from "./types";
  import { Button } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
  import {
    paneViewFor,
    STORY_TEAM,
    storyCards,
  } from "$lib/components/circleChat/pane/paneStoryViews";
  import ActivitySurface from "./ActivitySurface.svelte";
  import { NEEDS_YOU, SHARED_ASKS, WORTH_KNOWING } from "./activityFixtures";
  import { BACKEND_PANE_SPECS, RATE_LIMITS, SDK_RELEASE } from "./backendFixtures";

  interface Props {
    story: ActivityStory;
    status?: LabStatus;
    theme?: StoryTheme;
  }

  const { story, status = "ready", theme }: Props = $props();

  const viewFor = paneViewFor({ state: "ready", cards: storyCards(BACKEND_PANE_SPECS) });

  const SETUPS: Record<ActivityStory, ActivitySurfaceSetup> = {
    conversation: { selected: RATE_LIMITS.stack.id, focus: "reply" },
    approval: { selected: "src-agent-approval", focus: "reply" },
    dm: { selected: "v2-dm-ana", focus: "reply" },
    keys: { selected: RATE_LIMITS.stack.id, mode: "preview", focus: "list" },
    worthKnowing: { tab: "worthKnowing", selected: SDK_RELEASE.stack.id },
    empty: {},
    phoneList: {},
    phonePushed: { selected: RATE_LIMITS.stack.id, pushed: true },
  };

  const setup = SETUPS[untrack(() => story)];

  let needsYou = $state<ReadonlyArray<ActivityItem>>(
    untrack(() => (story === "empty" ? [] : NEEDS_YOU)),
  );
  let worthKnowing = $state<ReadonlyArray<ActivityItem>>(WORTH_KNOWING);

  const asked = $derived(needsYou.some((item) => item.stack.id === SHARED_ASKS.stack.id));

  const toggleQuestion = () => {
    if (asked) {
      needsYou = NEEDS_YOU;
      worthKnowing = WORTH_KNOWING;

      return;
    }

    const [call, ...rest] = NEEDS_YOU;

    needsYou = call ? [call, SHARED_ASKS, ...rest] : [SHARED_ASKS];
    worthKnowing = WORTH_KNOWING.filter((item) => item.stack.id !== SHARED_ASKS.stack.id);
  };
</script>

<ChatStoryProvider
  {viewFor}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  {#if story === "worthKnowing"}
    <div class="flex items-center gap-2 px-4 text-xs text-muted-foreground">
      <span>Story control:</span>
      <Button variant="outline" size="sm" class="h-7 text-xs" onclick={toggleQuestion}>
        {asked ? "Reset" : "Claude Code asks you something in Maya's chat"}
      </Button>
    </div>
  {:else if story === "keys"}
    <p class="px-4 text-xs text-muted-foreground">
      Story control: J or K moves (preview first, live after a beat), E marks it done, Esc in the
      pane comes back to the list.
    </p>
  {/if}

  <div
    class="h-[780px] min-h-0 overflow-hidden rounded-xl border border-border/70 max-md:h-[calc(100dvh-3rem)] max-md:rounded-none max-md:border-x-0"
  >
    <ActivitySurface
      {status}
      {needsYou}
      {worthKnowing}
      initialTab={setup.tab}
      initialSelectedId={setup.selected}
      initialMode={setup.mode}
      initialPushed={setup.pushed}
      initialFocus={setup.focus}
    />
  </div>
</ChatStoryProvider>
