<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="my-3 grid grid-cols-2 items-start gap-2 [&>*]:my-0">{@render children()}</div>
