<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="@container my-3">
  <div class="@md:grid-cols-2 grid grid-cols-1 items-stretch gap-3 [&>*]:my-0">
    {@render children()}
  </div>
</div>
