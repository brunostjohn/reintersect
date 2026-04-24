<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { DEV } from "esm-env";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "$lib/components/tiptap/NodeViewWrapper.svelte";
  import InteractiveFile from "$lib/components/tiptap/SvelteRenderer/nodes/InteractiveFile/InteractiveFile.svelte";
  import { cn } from "$lib/utils";

  const { node, selected }: NodeViewProps = $props();

  const { id, title, size, type, file } = $derived(node.attrs) as {
    id: string;
    title: string;
    size: number;
    type: string;
    file?: string;
  };
</script>

<NodeViewWrapper class="relative w-fit text-center leading-none">
  <InteractiveFile {id} {title} {size} {type} {file} {selected} />
</NodeViewWrapper>
