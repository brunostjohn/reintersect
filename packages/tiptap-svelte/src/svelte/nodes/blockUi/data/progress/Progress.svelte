<script lang="ts">
  import type { ProgressAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import { progressView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    attrs: Pick<ProgressAttrs, "label" | "value" | "max" | "unit">;
  }

  const { attrs }: Props = $props();

  const hydration = useContentHydration();

  const max = $derived(attrs.max ?? 100);
  const view = $derived(
    progressView({
      value: attrs.value,
      max: attrs.max,
      unit: attrs.unit,
      hydrated: hydration.current,
    }),
  );
</script>

<div class="notiptap flex min-w-0 flex-col gap-1.5" data-type="uiProgress">
  <div class="flex min-w-0 items-baseline justify-between gap-3">
    {#if attrs.label !== undefined}
      <BlockUiLabel
        labelRole="meta"
        text={attrs.label}
        class={cn(BLOCK_UI_TYPE.label, "text-foreground")}
      />
    {/if}
    <span class={cn(BLOCK_UI_TYPE.meta, "ms-auto shrink-0 tabular-nums")} aria-hidden="true"
      >{view.text}</span
    >
  </div>
  <div
    class="h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08]"
    role="progressbar"
    aria-label={attrs.label ?? m.integration_blocks_data_progress_label()}
    aria-valuemin={0}
    aria-valuemax={max}
    aria-valuenow={Math.min(attrs.value, max)}
    aria-valuetext={view.spoken}
  >
    <div
      class={cn("h-full rounded-full", TONE_CLASSES.neutral.fill)}
      style:width="{view.fraction * 100}%"
    ></div>
  </div>
</div>
