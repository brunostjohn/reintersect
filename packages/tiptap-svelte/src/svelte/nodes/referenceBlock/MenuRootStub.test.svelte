<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    dropdownOpen?: boolean;
  }

  let { children, dropdownOpen = $bindable(false) }: Props = $props();
</script>

<div data-menu-open={dropdownOpen}>{@render children?.()}</div>
