<script module lang="ts">
  import type { LoopStripKind } from "$lib/components/circleChat/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent } from "storybook/test";
  import LoopStripChip from "./LoopStripChip.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Loop strip chip",
    component: LoopStripChip,
    parameters: { layout: "fullscreen" },
  });

  const KINDS: ReadonlyArray<LoopStripKind> = ["waitingOnYou", "agreed", "new", "done"];
  const FEW: Record<LoopStripKind, number> = { waitingOnYou: 1, agreed: 2, new: 4, done: 1 };
  const MANY: Record<LoopStripKind, number> = { waitingOnYou: 12, agreed: 7, new: 148, done: 23 };

  const focusFirstChip = async () => {
    await userEvent.tab();
  };
</script>

{#snippet strip(counts: Record<LoopStripKind, number>, pressed: LoopStripKind | null)}
  <div class="flex flex-wrap items-center gap-x-0.5 gap-y-1">
    <span class="px-1 text-xs text-muted-foreground">Since yesterday</span>
    {#each KINDS as kind (kind)}
      <LoopStripChip {kind} count={counts[kind]} pressed={pressed === kind} />
    {/each}
  </div>
{/snippet}

{#snippet sheet(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="px-3">
    {@render strip(FEW, null)}
    {@render strip(FEW, "waitingOnYou")}
    {@render strip(MANY, "agreed")}
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Rest and pressed">{@render sheet("column", undefined)}</Story>

<Story asChild name="Rest and pressed, dark">{@render sheet("column", "dark")}</Story>

<Story asChild name="Rest and pressed, light">{@render sheet("column", "light")}</Story>

<Story asChild name="Narrow container, dark">{@render sheet("narrow", "dark")}</Story>

<Story asChild name="Keyboard focus, dark" play={focusFirstChip}
  >{@render sheet("column", "dark")}</Story
>
