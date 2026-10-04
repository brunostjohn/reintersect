<script lang="ts">
  import type { MentionNodeAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import { cn } from "@reintersect/ui/utils";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import InteractiveMention from "./InteractiveMention.svelte";

  const { node, selected }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as MentionNodeAttrs);
</script>

<NodeViewWrapper as="span" class="inline">
  <InteractiveMention
    id={attrs.id}
    text={attrs.text}
    itemType={attrs.itemType}
    emoji={attrs.emoji}
    contextLabel={attrs.contextLabel}
    class={cn("select-none", selected && "mention-chip-node-selected")}
  />
</NodeViewWrapper>
