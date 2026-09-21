<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveExternalReference from "./InteractiveExternalReference.svelte";
  import StaticExternalReference from "./StaticExternalReference.svelte";

  const props: ExternalReferenceProps = $props();

  const interactive = useRichContentInteractive();
</script>

{#if interactive.current}
  <InteractiveExternalReference {...props} />
{:else}
  <StaticExternalReference {...props} />
{/if}
