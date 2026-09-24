<script lang="ts">
  import type { ReferenceCardProps } from "./types";
  import LinearCycleCard from "#svelte/nodes/externalReference/LinearCycleCard.svelte";
  import LinearIssueCard from "#svelte/nodes/externalReference/LinearIssueCard.svelte";
  import LinearProjectCard from "#svelte/nodes/externalReference/LinearProjectCard.svelte";

  const { details }: ReferenceCardProps = $props();

  const linear = $derived(details.provider === "linear" ? details : undefined);
</script>

{#if linear?.kind === "project"}
  <LinearProjectCard project={linear} />
{:else if linear?.kind === "cycle"}
  <LinearCycleCard cycle={linear} />
{:else if linear}
  <LinearIssueCard issue={linear} />
{/if}
