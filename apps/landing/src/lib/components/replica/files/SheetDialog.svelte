<script lang="ts">
  import type { StorySheet } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import SheetGrid from "$lib/components/replica/files/SheetGrid.svelte";
  import { easeOut } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    sheet: StorySheet;
    progress: number;
    activeSheet: string;
    compact: boolean;
    scrollX?: number;
  }

  const { sheet, progress, activeSheet, compact, scrollX = 0 }: Props = $props();

  const shown = $derived(easeOut(progress));
  const dialogStyle = $derived(
    shown >= 1 ? undefined : `opacity: ${shown}; transform: scale(${0.98 + shown * 0.02})`,
  );
</script>

<div
  class={["absolute inset-0 z-50 flex items-center justify-center", !compact && "p-4"]}
  style:visibility={progress <= 0 ? "hidden" : undefined}
>
  <div class="absolute inset-0 bg-black/80" style:opacity={shown}></div>

  <div
    class={[
      "relative grid w-full grid-rows-[auto_1fr] gap-0 overflow-hidden border bg-background p-0 shadow-lg",
      compact ? "h-full max-w-none rounded-none" : "h-[90%] max-w-5xl rounded-lg",
    ]}
    style={dialogStyle}
    data-demo={TARGETS.sheetDialog}
  >
    <header class="flex min-w-0 items-center gap-1 border-b py-1 pl-4 pr-1">
      <div class="min-w-0 flex-1 truncate text-sm font-medium">{sheet.fileName}</div>
      <span
        class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground [&_svg]:size-5"
      >
        <Icon id="external-link" size={20} />
      </span>
      <span
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground"
      >
        <Icon id="download" size={16} class="size-4" />
      </span>
      <span
        class="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground"
      >
        <Icon id="x" size={20} class="size-5" />
      </span>
    </header>

    <div class="min-h-0 overflow-hidden"><SheetGrid {sheet} {activeSheet} {scrollX} /></div>
  </div>
</div>
