<script lang="ts">
  import type { FuzzStoryMode, FuzzStoryTheme } from "./storyFuzz.ts";
  import { fuzzBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { Array } from "effect";
  import FuzzStoryScrollRow from "./FuzzStoryScrollRow.svelte";
  import { fuzzRows } from "./storyFuzz.ts";
  import { useFuzzStoryTheme } from "./storyFuzzTheme.svelte.ts";
  import { StoryRowBand } from "./storyRowBand.ts";

  interface Props {
    seed: number;
    count: number;
    width: number;
    mode: FuzzStoryMode;
    theme: FuzzStoryTheme;
  }

  const { seed, count, width, mode, theme }: Props = $props();

  useFuzzStoryTheme(() => theme);

  const band = new StoryRowBand();

  const blocks = $derived(
    Array.map(fuzzRows({ start: seed, count, mode }), (row) => fuzzBlock(row)),
  );
</script>

<div
  class={["bg-background text-foreground", theme === "dark" && "dark"]}
  data-fuzz-list={`${mode}:${seed}:${count}:${width}`}
>
  <div
    class="h-[720px] overflow-y-auto overscroll-contain p-4"
    data-fuzz-scroller
    {@attach band.attach}
  >
    {#each blocks as block (`${block.mode}:${block.seed}:${width}`)}
      <FuzzStoryScrollRow {block} {width} {band} />
    {/each}
  </div>
</div>
