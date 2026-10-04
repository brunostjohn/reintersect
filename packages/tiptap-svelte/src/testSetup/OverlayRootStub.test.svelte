<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";

  interface Props {
    children?: Snippet;
    dropdownOpen?: boolean;
    open?: boolean;
    [key: string]: unknown;
  }

  let { children, dropdownOpen = $bindable(false), open = $bindable(false) }: Props = $props();

  setContext("presence-open", () => open || dropdownOpen);
</script>

{@render children?.()}
