<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="my-3 flex flex-wrap gap-2">
  {@render children()}
</div>
