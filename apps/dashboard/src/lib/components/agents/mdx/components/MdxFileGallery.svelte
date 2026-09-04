<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="not-prose my-3 flex max-w-full flex-wrap items-start gap-2 [&>*]:my-0">
  {@render children()}
</div>
