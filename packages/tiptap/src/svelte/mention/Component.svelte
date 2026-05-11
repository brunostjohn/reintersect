<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";

  const { ...rest }: NodeViewProps = $props();
</script>

<NodeViewWrapper> <div></div> </NodeViewWrapper>
