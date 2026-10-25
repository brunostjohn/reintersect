<script lang="ts">
  import type { StorySheet } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import SheetSnapshot from "$lib/components/replica/files/SheetSnapshot.svelte";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    sheet: StorySheet;
    ready: boolean;
    class?: string;
  }

  const { sheet, ready, class: className }: Props = $props();
</script>

<div
  class={[
    "relative flex w-40 max-w-full flex-col gap-1.5 rounded-xl border border-border/70 bg-muted/45 p-1",
    ready && "cursor-zoom-in",
    className,
  ]}
  data-demo={TARGETS.fileCard(sheet.id)}
>
  <span
    class="pointer-events-none relative flex aspect-video flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-background/70 outline outline-1 -outline-offset-1 outline-white/10"
  >
    <Icon id="file-spreadsheet" size={24} class="shrink-0 text-[#4ade80]" />
    {#if ready}
      <span class="absolute inset-0 [&>*]:size-full">
        <span class="block overflow-hidden bg-background">
          <span class="block w-[200%] origin-top-left scale-50"><SheetSnapshot {sheet} /></span>
        </span>
      </span>
    {/if}
  </span>

  <span class="pointer-events-none flex min-w-0 flex-col gap-0.5 px-1.5 pb-1">
    <span class="truncate text-[13px] font-medium leading-[18px]">{sheet.fileName}</span>
    <span class="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
      <span
        class="inline-block shrink-0 whitespace-nowrap rounded-[5px] bg-[#4ade80]/15 px-[5px] py-px text-[10px] font-bold uppercase leading-[1.4] tracking-[0.04em] text-[#4ade80]"
        >{sheet.extension}</span
      >
      <span class="truncate tabular-nums">{sheet.size}</span>
    </span>
  </span>
</div>
