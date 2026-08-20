<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<ol class="notiptap my-3 [counter-reset:agent-step]">
  {@render children()}
</ol>
