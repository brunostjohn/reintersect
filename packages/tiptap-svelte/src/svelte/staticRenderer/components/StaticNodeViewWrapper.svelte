<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    as: "div" | "span";
    children?: Snippet;
  }

  const { as, children }: Props = $props();
</script>

<svelte:element
  this={as}
  contenteditable="false"
  data-node-view-wrapper=""
  style="white-space: normal;"
>
  {@render children?.()}
</svelte:element>
