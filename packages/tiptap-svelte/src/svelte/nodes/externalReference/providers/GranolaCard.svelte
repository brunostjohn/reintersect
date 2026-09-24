<script lang="ts">
  import type { ReferenceCardProps } from "./types";
  import GranolaNoteCard from "#svelte/nodes/externalReference/GranolaNoteCard.svelte";

  const { details }: ReferenceCardProps = $props();

  const note = $derived(details.provider === "granola" ? details : undefined);
</script>

{#if note}
  <GranolaNoteCard {note} />
{/if}
