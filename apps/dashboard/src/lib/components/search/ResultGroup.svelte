<script lang="ts" generics="HitType extends Hit<D>, D extends MeiliIndexDocument">
  import type { MeiliIndexDocument, MeiliIndexName } from "@reintersect/backend/meilisearch";
  import { Command } from "@reintersect/ui";
  import type { Hit } from "meilisearch";
  import ResultItem from "./ResultItem.svelte";

  interface Props<H extends Hit<D>, D extends MeiliIndexDocument> {
    indexUid: MeiliIndexName;
    hits: H[];
    isDisplayed: boolean;
    query: string;
    hasSelectedFromPreviousSearch: boolean;
  }

  const {
    indexUid: hitType,
    hits,
    isDisplayed,
    query,
    hasSelectedFromPreviousSearch,
  }: Props<HitType, D> = $props();

  const hitTypeToName = (hitType: MeiliIndexName) => {
    if (hitType === "posts") return "Conversations";
    if (hitType === "circles") return "Circles";
    if (hitType === "members") return "People";
    return "Unknown";
  };
</script>

{#if isDisplayed && hits.length > 0}
  <Command.Group heading={hitTypeToName(hitType)} class="max-w-full overflow-x-hidden">
    {#each hits as hit (hit.id)}
      <ResultItem {hit} {hitType} {query} {hasSelectedFromPreviousSearch} />
    {/each}
  </Command.Group>
{/if}
