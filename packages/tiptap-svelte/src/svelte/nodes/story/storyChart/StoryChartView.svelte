<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import StoryChartNode from "./StoryChartNode.svelte";

  const { node }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <StoryChartNode chart={node.attrs.chart} sources={node.attrs.sources} />
</NodeViewWrapper>
