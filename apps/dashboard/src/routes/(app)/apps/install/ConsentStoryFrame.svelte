<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col px-4 py-8 sm:px-6">{@render children()}</div>
