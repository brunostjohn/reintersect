<script lang="ts">
  import type { MetricAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { deltaView, formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import BlockUiGlyph from "#svelte/nodes/blockUi/primitives/BlockUiGlyph.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { TILE_SURFACE_CLASS, TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import Sparkline from "./Sparkline.svelte";

  interface Props {
    attrs: Pick<
      MetricAttrs,
      "label" | "value" | "format" | "unit" | "currency" | "delta" | "trend"
    >;
  }

  const { attrs }: Props = $props();

  const hydration = useContentHydration();

  const display = $derived({ format: attrs.format, unit: attrs.unit, currency: attrs.currency });
  const value = $derived(
    formatBlockNumber({
      ...display,
      value: attrs.value,
      density: "full",
      hydrated: hydration.current,
    }),
  );
  const delta = $derived(
    attrs.delta && deltaView({ delta: attrs.delta, metric: display, hydrated: hydration.current }),
  );
</script>

<div
  class={cn("@container/metric flex min-w-0 flex-col gap-1 rounded-lg px-3 py-2.5", TILE_SURFACE_CLASS)}
  data-type="uiMetric"
>
  <BlockUiLabel labelRole="meta" text={attrs.label} class={BLOCK_UI_TYPE.meta} />
  <div class="flex min-w-0 flex-wrap items-end justify-between gap-x-3 gap-y-1">
    <span
      class={cn(
        BLOCK_UI_TYPE.metricValue,
        "min-w-0 text-xl leading-7 tracking-tight text-foreground break-words @[160px]/metric:text-2xl @[160px]/metric:leading-[30px]",
      )}
      title={value.exact}
      data-metric-value
    >
      {#if value.compact}
        <span aria-hidden="true">{value.text}</span>
        <span class="sr-only">{value.exact}</span>
      {:else}
        {value.text}
      {/if}
    </span>
    {#if attrs.trend !== undefined}
      <Sparkline values={attrs.trend} {display} />
    {/if}
  </div>
  {#if delta}
    <span
      class={cn(
        "inline-flex min-w-0 items-center gap-1 text-xs font-medium leading-4 tabular-nums",
        TONE_CLASSES[delta.tone].ink,
      )}
      data-sentiment={delta.sentiment}
    >
      <BlockUiGlyph name={delta.glyph} class="size-3.5" />
      <span class="min-w-0 break-words" aria-hidden="true">{delta.text}</span>
      <span class="sr-only">{delta.spoken}</span>
    </span>
  {/if}
</div>
