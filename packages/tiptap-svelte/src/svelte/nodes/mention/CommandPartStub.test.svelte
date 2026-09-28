<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    ref?: HTMLElement | null;
    [key: string]: unknown;
  }

  let { children, ref = $bindable(null), ...rest }: Props = $props();
</script>

<div bind:this={ref} {...rest}>{@render children?.()}</div>
