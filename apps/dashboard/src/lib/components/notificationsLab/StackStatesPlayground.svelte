<script module lang="ts">
  export type StackStoryState =
    | "sheet"
    | "collapsed"
    | "expanded"
    | "one"
    | "many"
    | "read"
    | "snoozed"
    | "loading"
    | "empty"
    | "error"
    | "live";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { LabStack } from "./types";
  import { Button } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import {
    DECIDED,
    DONE_SEEN,
    IN_MOTION,
    MAYA,
    ONE_ITEM,
    READ_STACK,
    SNOOZED,
    WAITING,
  } from "./labFixtures";
  import StackCard from "./StackCard.svelte";
  import StackList from "./StackList.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  interface Props {
    variant: StackStoryState;
    theme?: StoryTheme;
  }

  const { variant, theme }: Props = $props();

  const LIVE_LINES = [
    "Also, can we keep the old price for anyone who signed up this week?",
    "Theo says the coupon can do both.",
    "Last thing: is 20% the final number?",
  ];

  let live = $state<LabStack>(WAITING);
  let tick = $state(0);

  const pushMessage = () => {
    const text = LIVE_LINES[tick % LIVE_LINES.length] ?? "";

    tick += 1;
    live = {
      ...live,
      lead: text,
      newCount: live.newCount + 1,
      updatedAt: `9:4${Math.min(9, tick + 1)}`,
      events: [
        ...live.events,
        { kind: "message", id: `live-${tick}`, person: MAYA, text, at: "now", toYou: true },
      ],
    };
  };

  const CELLS = [
    { label: "Collapsed, many items", stack: WAITING, expanded: false },
    { label: "Expanded", stack: WAITING, expanded: true },
    { label: "One item", stack: ONE_ITEM, expanded: false },
    { label: "Read", stack: READ_STACK, expanded: false },
    { label: "Snoozed", stack: SNOOZED, expanded: false },
  ];
</script>

<PrimitiveStoryFrame {theme} width="column">
  {#if variant === "sheet"}
    <div class="grid gap-8 px-4">
      {#each CELLS as cell (cell.label)}
        <div class="flex flex-col gap-2">
          <p class="text-[11px] font-medium text-muted-foreground">{cell.label}</p>
          <StackCard stack={cell.stack} expanded={cell.expanded} />
        </div>
      {/each}
      <div class="flex flex-col gap-2">
        <p class="text-[11px] font-medium text-muted-foreground">Compact, in a list</p>
        <StackList stacks={[IN_MOTION, DECIDED, DONE_SEEN]} />
      </div>
      <div class="flex flex-col gap-2">
        <p class="text-[11px] font-medium text-muted-foreground">Loading</p>
        <StackSkeleton count={1} />
      </div>
      <div class="flex flex-col gap-2">
        <p class="text-[11px] font-medium text-muted-foreground">Empty and error</p>
        <div class="grid gap-3 rounded-xl border border-border/70 @container sm:grid-cols-2">
          <LabEmpty />
          <LabError />
        </div>
      </div>
    </div>
  {:else}
    <div class="px-4">
      {#if variant === "collapsed"}
        <StackCard stack={WAITING} />
      {:else if variant === "expanded"}
        <StackCard stack={WAITING} expanded />
      {:else if variant === "one"}
        <StackCard stack={ONE_ITEM} />
      {:else if variant === "many"}
        <StackCard stack={IN_MOTION} expanded />
      {:else if variant === "read"}
        <StackCard stack={READ_STACK} />
      {:else if variant === "snoozed"}
        <StackCard stack={SNOOZED} />
      {:else if variant === "loading"}
        <StackSkeleton />
      {:else if variant === "empty"}
        <LabEmpty />
      {:else if variant === "error"}
        <LabError />
      {:else}
        <div class="flex flex-col gap-3">
          <StackCard stack={live} />
          <Button variant="outline" size="sm" class="self-start" onclick={pushMessage}>
            Simulate a new message from Maya
          </Button>
        </div>
      {/if}
    </div>
  {/if}
</PrimitiveStoryFrame>
