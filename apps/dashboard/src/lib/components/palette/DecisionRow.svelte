<script lang="ts">
  import type { DecisionSearchResult, SearchResult } from "$lib/search/types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: DecisionSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const intent = usePrefetchIntent();
  usePostPrefetch(() => ({
    active: intent.active,
    postId: result.postId,
    teamId: result.teamId,
    includeAgentRuns: true,
    includeEntryData: true,
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _revision = usePrefetch(() => ({
    queries:
      intent.active && result.decisionId
        ? queries.decisions.byId({ decisionId: result.decisionId, postId: result.postId })
        : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const label = $derived(
    result.circleName
      ? m.palette_row_decision_in_circle({ circleName: result.circleName })
      : m.common_labels_decision(),
  );
</script>

<PaletteRow {result} {onSelect} {@attach intent.attach}>
  {#snippet leading()}
    <Gavel aria-hidden="true" />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {label}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}
</PaletteRow>
