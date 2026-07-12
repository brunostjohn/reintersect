<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { MentionNodeAttrs } from "@/isomorphic";
  import { cn } from "@reintersect/ui";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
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
    class={cn("select-none", selected && "ring-ring/70 ring-2 ring-offset-1")}
  />
</NodeViewWrapper>
