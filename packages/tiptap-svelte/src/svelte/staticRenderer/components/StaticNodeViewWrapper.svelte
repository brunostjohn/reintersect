<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    as: "div" | "span";
    nodeType: string;
    children?: Snippet;
  }

  const { as, nodeType, children }: Props = $props();
</script>

<svelte:element
  this={as}
  contenteditable="false"
  data-node-view-wrapper=""
  data-node-type={nodeType}
  style="white-space: normal;"
>
  {@render children?.()}
</svelte:element>
