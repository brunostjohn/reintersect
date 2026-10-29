<script module lang="ts">
  import { ChartAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import { StoryChartAttrsSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
  import { Schema } from "effect";

  const decodeChart = Schema.decodeUnknownOption(ChartAttrsSchema);

  const decodeSources = Schema.decodeUnknownOption(StoryChartAttrsSchema.fields.sources);
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";
  import Chart from "#svelte/nodes/blockUi/data/chart/Chart.svelte";
  import {
    STORY_CHART_CITATIONS_CLASS,
    STORY_CHART_CITATIONS_HIT_CLASS,
    STORY_CHART_CLASS,
  } from "#svelte/nodes/story/visual.ts";

  interface Props {
    chart?: unknown;
    sources?: unknown;
  }

  const { chart, sources }: Props = $props();

  const attrs = $derived(Option.getOrNull(decodeChart(chart)));
  const citations = $derived(Option.getOrElse(decodeSources(sources), () => []));
</script>

{#snippet cited()}
  <span class={STORY_CHART_CITATIONS_CLASS} data-story-chart-citations="">
    <ProvenanceMark sources={citations}>
      <span class={STORY_CHART_CITATIONS_HIT_CLASS}>
        {m.editor_provenance_citation_count({ count: citations.length })}
      </span>
    </ProvenanceMark>
  </span>
{/snippet}

{#if attrs}
  <div
    class={STORY_CHART_CLASS}
    contenteditable="false"
    data-story-chart={attrs.kind}
    data-anchor-skip=""
    data-rei-copy-ignore
  >
    <Chart {attrs} aside={citations.length > 0 ? cited : undefined} />
  </div>
{/if}
