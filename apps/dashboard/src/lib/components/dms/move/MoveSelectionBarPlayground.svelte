<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import MoveSelectionBar from "./MoveSelectionBar.svelte";

  interface Props {
    count?: number;
    capped?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { count = 3, capped = false, theme, width = "column" }: Props = $props();

  let cancelled = $state(0);
  let moved = $state(0);
</script>

<PrimitiveStoryFrame {theme} {width}>
  <div data-move-bar-story="" data-cancelled={cancelled} data-moved={moved}>
    <MoveSelectionBar
      {count}
      {capped}
      oncancel={() => (cancelled += 1)}
      onmove={() => (moved += 1)}
    />
  </div>
</PrimitiveStoryFrame>
