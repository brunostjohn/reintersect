<script lang="ts" generics="HitType extends Hit<D>, D extends MeiliIndexDocument">
  import type { MeiliIndexDocument, MeiliIndexName } from "@reintersect/backend/meilisearch";
  import type { Hit } from "meilisearch";
  import ResultItem from "./ResultItem.svelte";

  interface Props<H extends Hit<D>, D extends MeiliIndexDocument> {
    indexUid: MeiliIndexName;
    hits: H[];
    isDisplayed: boolean;
    index: number;
  }

  const { indexUid: hitType, hits, isDisplayed, index }: Props<HitType, D> = $props();

  const hitTypeToName = (hitType: MeiliIndexName) => {
    if (hitType === "posts") return "Conversations";
    if (hitType === "circles") return "Circles";
    if (hitType === "members") return "People";
    return "Unknown";
  };
</script>

{#if isDisplayed && hits.length > 0}
  <div
    class="text-muted-foreground bg-background sticky top-0 border-b bg-opacity-50 p-1 px-4 text-xs backdrop-blur-md backdrop-saturate-150"
    class:border-t={index !== 0}
  >
    {hitTypeToName(hitType)}
  </div>
  <div class="px-4">
    {#each hits as hit (hit.id)}
      <ResultItem {hit} {hitType} />
    {/each}
  </div>
{/if}
