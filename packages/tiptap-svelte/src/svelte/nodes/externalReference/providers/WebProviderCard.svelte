<script lang="ts">
  import type { ReferenceCardProps } from "./types";
  import WebCard from "#svelte/nodes/externalReference/WebCard.svelte";

  const { details }: ReferenceCardProps = $props();

  const web = $derived(details.provider === "web" ? details : undefined);
</script>

{#if web}
  <WebCard {web} />
{/if}
