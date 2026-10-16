<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import IntegrationBlockPending from "./IntegrationBlockPending.svelte";

  const { node }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <IntegrationBlockPending
    title={node.attrs.title}
    app={{ name: node.attrs.appName, iconUrl: node.attrs.iconUrl ?? undefined }}
  />
</NodeViewWrapper>
