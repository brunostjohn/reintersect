<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ol
  class="notiptap my-3 [counter-reset:agent-step] [&_img]:rounded-lg [&_img]:border [&_img]:border-card-foreground/15"
>
  {@render children()}
</ol>
