<script lang="ts">
  import type { Snippet } from "svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";

  interface Props {
    live: boolean;
    children: Snippet;
  }

  const { live, children }: Props = $props();

  setRichContentInteractive(() => live);
</script>

{@render children()}
