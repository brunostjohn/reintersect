<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children?: Snippet;
    [key: string]: unknown;
  }

  const { children, ...rest }: Props = $props();
</script>

<button type="button" {...rest}>{@render children?.()}</button>
