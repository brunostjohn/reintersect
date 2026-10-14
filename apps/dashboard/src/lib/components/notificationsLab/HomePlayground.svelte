<script module lang="ts">
  export type HomeStory = "today" | "catchUp" | "movesUp" | "badge";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { HomeMode } from "./HomePage.svelte";
  import type { LabStack, LabStatus } from "./types";
  import { Button } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import HomeNavBadge from "./HomeNavBadge.svelte";
  import HomePage from "./HomePage.svelte";
  import { AGENT_NOUNS, HOME_BRIEF, HOME_STACKS, withAgentQuestion } from "./homeFixtures";
  import { AMBIENT } from "./labFixtures";
  import {
    BRIEF_MESSAGES,
    BRIEF_SINCE,
    RIVER_WEEK,
    RIVER_YESTERDAY,
    TODAY_DONE,
  } from "./labScenarioFixtures";
  import { AGENT_RUNS_WEEK, AGENT_RUNS_YESTERDAY, APP_AMBIENT } from "./sourceFixtures";

  interface Props {
    story: HomeStory;
    status?: LabStatus;
    theme?: StoryTheme;
  }

  const { story, status = "ready", theme }: Props = $props();

  let mode = $state<HomeMode>(untrack(() => (story === "catchUp" ? "catchUp" : "today")));
  let stacks = $state<ReadonlyArray<LabStack>>(HOME_STACKS);

  const movedUp = $derived(stacks !== HOME_STACKS);

  $effect(() => {
    if (story !== "movesUp") return;

    const timer = setTimeout(() => {
      stacks = withAgentQuestion(HOME_STACKS);
    }, 1400);

    return () => clearTimeout(timer);
  });

  const BADGES = [
    { label: "Five things need you", needsYou: 5, worthKnowing: 5, active: true },
    { label: "Twelve need you, capped", needsYou: 12, worthKnowing: 2, active: false },
    { label: "Only worth knowing: a dot", needsYou: 0, worthKnowing: 3, active: false },
    { label: "Nothing: no mark", needsYou: 0, worthKnowing: 0, active: false },
  ];
</script>

<PrimitiveStoryFrame {theme} width="main" class="mx-auto">
  {#if story === "badge"}
    <div class="grid gap-4 px-4 sm:grid-cols-2">
      {#each BADGES as badge (badge.label)}
        <div class="flex flex-col gap-1.5">
          <p class="text-[11px] font-medium text-muted-foreground">{badge.label}</p>
          <div class="w-72 rounded-xl border border-border/70 bg-background p-2">
            <HomeNavBadge
              needsYou={badge.needsYou}
              worthKnowing={badge.worthKnowing}
              active={badge.active}
            />
          </div>
        </div>
      {/each}
    </div>
  {:else}
    {#if story === "catchUp"}
      <div
        class="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 text-xs text-muted-foreground"
      >
        <span>Story control:</span>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-xs"
          onclick={() => (mode = mode === "today" ? "catchUp" : "today")}
        >
          {mode === "today" ? "Come back after the weekend" : "Show Today"}
        </Button>
      </div>
    {:else if story === "movesUp"}
      <div
        class="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 text-xs text-muted-foreground"
      >
        <span>Story control:</span>
        <Button
          variant="outline"
          size="sm"
          class="h-7 text-xs"
          onclick={() => (stacks = movedUp ? HOME_STACKS : withAgentQuestion(HOME_STACKS))}
        >
          {movedUp ? "Reset" : "Claude Code asks you a question in Maya's chat"}
        </Button>
      </div>
    {/if}

    <HomePage
      {status}
      bind:mode
      {stacks}
      yesterday={RIVER_YESTERDAY}
      week={RIVER_WEEK}
      yesterdayRuns={AGENT_RUNS_YESTERDAY}
      weekRuns={AGENT_RUNS_WEEK}
      ambient={AMBIENT}
      appAmbient={APP_AMBIENT}
      nouns={AGENT_NOUNS}
      brief={HOME_BRIEF}
      briefSince={BRIEF_SINCE}
      briefMessages={BRIEF_MESSAGES}
      snoozedCount={1}
      doneToday={TODAY_DONE}
    />
  {/if}
</PrimitiveStoryFrame>
