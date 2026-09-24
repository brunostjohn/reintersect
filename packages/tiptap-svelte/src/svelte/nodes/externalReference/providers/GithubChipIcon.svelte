<script lang="ts">
  import type { ReferenceChipIconProps } from "./types";
  import { parseGithubReferenceUrl } from "@reintersect/effect/schema/externalReferences";
  import GithubIcon from "#svelte/nodes/externalReference/GithubIcon.svelte";
  import GithubStatusIcon from "#svelte/nodes/externalReference/GithubStatusIcon.svelte";

  const { attrs, details }: ReferenceChipIconProps = $props();

  const target = $derived(parseGithubReferenceUrl(attrs.url));
  const github = $derived(details?.provider === "github" ? details : undefined);
</script>

{#if target}
  <GithubStatusIcon kind={target.kind} details={github} />
{:else}
  <GithubIcon />
{/if}
