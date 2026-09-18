<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    onclick?: (event: MouseEvent) => void;
    tooltip: string;
  }

  const { children, onclick, tooltip }: Props = $props();
</script>

<button type="button" {onclick} aria-label={tooltip}>
  {@render children?.()}
</button>
