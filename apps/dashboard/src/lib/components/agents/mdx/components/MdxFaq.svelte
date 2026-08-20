<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div
  class="border-card-foreground/15 divide-card-foreground/10 my-3 divide-y overflow-hidden rounded-lg border [&>details]:my-0 [&>details]:rounded-none [&>details]:border-0"
>
  {@render children()}
</div>
