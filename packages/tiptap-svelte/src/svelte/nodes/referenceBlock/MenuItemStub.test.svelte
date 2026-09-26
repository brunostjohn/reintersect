<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    disabled?: boolean;
    destructive?: boolean;
    onSelect?: () => void;
  }

  const { children, disabled = false, destructive = false, onSelect }: Props = $props();
</script>

<button type="button" role="menuitem" {disabled} data-destructive={destructive} onclick={onSelect}>
  {@render children?.()}
</button>
