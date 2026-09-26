<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";

  interface Props {
    open?: boolean;
    children?: Snippet;
    [key: string]: unknown;
  }

  const { open = false, children }: Props = $props();

  setContext("presence-open", () => open);
</script>

{@render children?.()}
