<script lang="ts">
  import type { FuzzOptions } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import type { FuzzStoryMode, FuzzStoryTheme } from "./storyFuzz.ts";
  import { fuzzBlock, fuzzBlockSource } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { Array } from "effect";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import FuzzStoryBlock from "./FuzzStoryBlock.svelte";
  import { fuzzRows } from "./storyFuzz.ts";
  import { useFuzzStoryTheme } from "./storyFuzzTheme.svelte.ts";

  interface Props {
    seed: number;
    count: number;
    width: number;
    mode: FuzzStoryMode;
    theme: FuzzStoryTheme;
    live?: boolean;
  }

  const { seed, count, width, mode, theme, live = true }: Props = $props();

  useFuzzStoryTheme(() => theme);
  setRichContentInteractive(() => live);

  const start = $derived(Math.max(0, Math.floor(Number(seed) || 0)));
  const total = $derived(Math.max(1, Math.floor(Number(count) || 1)));
  const columnWidth = $derived(Number(width) || 400);
  const blocks = $derived(
    Array.map(fuzzRows({ start, count: total, mode }), (row) => fuzzBlock(row)),
  );
  const page = $derived(`${mode}:${start}:${total}:${columnWidth}:${theme}`);

  $effect(() => {
    Reflect.set(globalThis, "__blockFuzzSource", (options: FuzzOptions) =>
      fuzzBlockSource(fuzzBlock(options)),
    );

    return () => Reflect.deleteProperty(globalThis, "__blockFuzzSource");
  });
</script>

<div
  data-fuzz-gallery
  data-fuzz-page={page}
  data-fuzz-live={live}
  class={["min-h-screen bg-background p-4 text-foreground", theme === "dark" && "dark"]}
>
  <div class="flex flex-col gap-8">
    {#each blocks as block (`${block.mode}:${block.seed}:${columnWidth}`)}
      <FuzzStoryBlock {block} width={columnWidth} />
    {/each}
  </div>
</div>
