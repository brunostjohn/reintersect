<script lang="ts">
  import type { MemberSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: MemberSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect} framed={false}>
  {#snippet leading()}
    <AvatarWrapper sizes="32px" memberId={result.id} class="size-8" presence />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.subtitle || m.palette_row_person_fallback()}
    {/if}
  {/snippet}
</PaletteRow>
