<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveFile from "./InteractiveFile.svelte";
  import StaticFile from "./StaticFile.svelte";

  const props: ComponentProps<typeof InteractiveFile> = $props();

  const interactive = useRichContentInteractive();
</script>

{#if interactive.current}
  <InteractiveFile {...props} />
{:else}
  <StaticFile {...props} />
{/if}
