<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="@container my-3">
  <div class="@md:grid-cols-2 @2xl:grid-cols-4 grid grid-cols-1 gap-2">
    {@render children()}
  </div>
</div>
