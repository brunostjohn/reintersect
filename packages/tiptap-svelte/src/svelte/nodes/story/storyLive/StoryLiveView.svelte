<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";

  const _props: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false} />
