<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    open?: boolean;
  }

  let { children, open = $bindable(false) }: Props = $props();
</script>

<div data-menu-open={open}>{@render children?.()}</div>
