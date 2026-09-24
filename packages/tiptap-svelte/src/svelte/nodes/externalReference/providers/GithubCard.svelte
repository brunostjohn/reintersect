<script lang="ts">
  import type { ReferenceCardProps } from "./types";
  import GithubReferenceCard from "#svelte/nodes/externalReference/GithubReferenceCard.svelte";

  const { details }: ReferenceCardProps = $props();

  const github = $derived(details.provider === "github" ? details : undefined);
</script>

{#if github}
  <GithubReferenceCard details={github} />
{/if}
