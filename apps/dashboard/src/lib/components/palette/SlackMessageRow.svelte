<script lang="ts">
  import type { SearchResult, SlackMessageSearchResult } from "$lib/search/types";
  import Archive from "@lucide/svelte/icons/archive";
  import { m } from "@reintersect/copy/messages";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: SlackMessageSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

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
    <Archive class="size-4" aria-hidden="true" />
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
