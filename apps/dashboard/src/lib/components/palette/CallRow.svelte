<script lang="ts">
  import type { CallSearchResult, SearchResult } from "$lib/search/types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: CallSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const label = $derived(
    result.circleName
      ? m.palette_call_in_circle({ circleName: result.circleName })
      : m.palette_call_label(),
  );
  const startedOn = $derived(
    result.startedAt === null
      ? null
      : new Date(result.startedAt).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
        }),
  );
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <Phone aria-hidden="true" />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {label}
    {#if startedOn}
      <span aria-hidden="true">·</span>
      {startedOn}
    {/if}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}
</PaletteRow>
