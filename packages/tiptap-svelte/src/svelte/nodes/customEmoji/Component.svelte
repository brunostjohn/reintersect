<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { cn } from "@reintersect/ui/utils";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import StaticCustomEmoji from "./StaticCustomEmoji.svelte";

  const { node, selected }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as { id: string | null; name: string | null });
</script>

<NodeViewWrapper as="span" class="inline">
  <StaticCustomEmoji
    id={attrs.id}
    name={attrs.name}
    class={cn("select-none", selected && "rounded-sm ring-2 ring-ring/60")}
  />
</NodeViewWrapper>
