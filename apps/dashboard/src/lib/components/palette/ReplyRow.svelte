<script lang="ts">
  import type { ReplySearchResult, SearchResult } from "$lib/search/types";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: ReplySearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const prefetch = usePostPrefetchIntent(() => ({ postId: result.postId, includeAgentRuns: true }));
  const circle = $derived([result.circleEmoji, result.circleName].filter(Boolean).join(" "));
  const byline = $derived(
    result.authorName ? `${result.authorName} replied in ${circle}` : `Reply in ${circle}`,
  );
</script>

<PaletteRow {result} {onSelect} framed={false} {@attach prefetch.intent}>
  {#snippet leading()}
    <AvatarWrapper
      sizes="32px"
      memberId={result.authorName ?? result.id}
      user={{ name: result.authorName, image: result.authorAvatar }}
      class="size-8"
    />
  {/snippet}

  {#snippet title()}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.title}
    {/if}
  {/snippet}

  {#snippet context()}
    {byline}
    <span aria-hidden="true">·</span>
    {result.postTitle}
  {/snippet}
</PaletteRow>
