<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";

  interface Props {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: Snippet;
    [key: string]: unknown;
  }

  const { open = false, onOpenChange, children }: Props = $props();

  setContext("presence-open", () => open);
</script>

<button
  type="button"
  data-testid="drawer-backdrop"
  aria-label="Close drawer"
  onclick={() => onOpenChange?.(false)}
></button>

{@render children?.()}
