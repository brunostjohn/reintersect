<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    BLOCK_UI_FRAME_CLASS,
    BLOCK_UI_SURFACE_CLASS,
  } from "#svelte/nodes/blockUi/frame/visual.ts";
  import { BLOCK_UI_INLINE_MARKS_CLASS } from "./visual.ts";

  interface Props {
    width?: "narrow" | "thread";
    theme?: "light" | "dark";
    dir?: "ltr" | "rtl";
    children: Snippet;
  }

  const { width = "thread", theme, dir, children }: Props = $props();

  const BLOCK_WIDTH_PX = { narrow: 320, thread: 560 };
</script>

<div class={{ dark: theme === "dark" }} {dir}>
  <div
    class="bg-background p-4 text-foreground"
    style:max-width={`${BLOCK_WIDTH_PX[width] + 32}px`}
  >
    <div class={[BLOCK_UI_FRAME_CLASS, BLOCK_UI_INLINE_MARKS_CLASS, BLOCK_UI_SURFACE_CLASS]}>
      <div class="flex min-w-0 flex-col gap-3 px-4 py-3.5">{@render children()}</div>
    </div>
  </div>
</div>
