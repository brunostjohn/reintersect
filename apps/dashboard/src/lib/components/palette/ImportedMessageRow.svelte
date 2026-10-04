<script lang="ts">
  import type { ImportedMessageSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import { PROVIDER_GLYPHS } from "$lib/components/chatArchive/archiveProvider";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: ImportedMessageSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const Glyph = $derived(PROVIDER_GLYPHS[result.provider]);
  const sameYear = $derived(new Date(result.createdAt).getFullYear() === new Date().getFullYear());
  const date = $derived(
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    }).format(result.createdAt),
  );
  const circle = $derived([result.circleEmoji, result.circleName].filter(Boolean).join(" "));
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <Glyph class="size-4" />
  {/snippet}

  {#snippet title()}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.title}
    {/if}
  {/snippet}

  {#snippet context()}
    {m.palette_row_slack_channel({ channel: result.channelName })}
    {#if result.author}
      <span aria-hidden="true">·</span>
      {result.author.name}
    {/if}
    <span aria-hidden="true">·</span>
    {date}
    <span aria-hidden="true">·</span>
    {circle}
    {#if result.postId}
      <span aria-hidden="true">·</span>
      {m.palette_row_slack_opened_as_conversation()}
    {/if}
  {/snippet}
</PaletteRow>
