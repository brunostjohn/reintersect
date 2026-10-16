<script lang="ts">
  import type { FuzzStoryMode, FuzzStoryTheme } from "./storyFuzz.ts";
  import { fuzzBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { Array } from "effect";
  import { onStoryUpgrade } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import FuzzStoryPair from "./FuzzStoryPair.svelte";
  import { fuzzRows } from "./storyFuzz.ts";
  import { useFuzzStoryTheme } from "./storyFuzzTheme.svelte.ts";

  interface Props {
    seed: number;
    count: number;
    width: number;
    mode: FuzzStoryMode;
    theme: FuzzStoryTheme;
    upgraded: boolean;
  }

  const { seed, count, width, mode, theme, upgraded }: Props = $props();

  useFuzzStoryTheme(() => theme);

  let flipped = $state(false);

  const live = $derived(upgraded || flipped);
  const blocks = $derived(
    Array.map(fuzzRows({ start: seed, count, mode }), (row) => fuzzBlock(row)),
  );
</script>

<div
  class={["min-h-screen bg-background p-4 text-foreground", theme === "dark" && "dark"]}
  data-fuzz-pairs={`${mode}:${seed}:${count}:${width}`}
  data-story-live={live}
  {@attach onStoryUpgrade(() => (flipped = true))}
>
  <div class="flex flex-col gap-10">
    {#each blocks as block (`${block.mode}:${block.seed}:${width}`)}
      <FuzzStoryPair {block} {width} upgraded={live} />
    {/each}
  </div>
</div>
