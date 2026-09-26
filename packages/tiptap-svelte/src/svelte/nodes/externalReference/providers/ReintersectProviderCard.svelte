<script lang="ts">
  import type { ReferenceCardProps } from "./types";
  import ReintersectCard from "#svelte/nodes/externalReference/ReintersectCard.svelte";

  const { details }: ReferenceCardProps = $props();

  const reintersect = $derived(details.provider === "reintersect" ? details : undefined);
</script>

{#if reintersect}
  <ReintersectCard {reintersect} />
{/if}
