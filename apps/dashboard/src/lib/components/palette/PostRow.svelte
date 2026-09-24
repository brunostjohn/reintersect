<script lang="ts">
  import type { PostSearchResult, SearchResult } from "$lib/search/types";
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import { Badge } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { usePostPrefetchIntent } from "$lib/prefetches/usePostPrefetch.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: PostSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const prefetch = usePostPrefetchIntent(() => ({ postId: result.id, includeAgentRuns: true }));
  const circle = $derived([result.circleEmoji, result.circleName].filter(Boolean).join(" "));
  const byline = $derived(result.authorName ? `${result.authorName} in ${circle}` : circle);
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
    {result.title}
  {/snippet}

  {#snippet context()}
    {byline}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}

  {#snippet trailing()}
    {#if result.decidedAt !== undefined}
      <Badge
        variant="secondary"
        class="shrink-0 gap-1 rounded-full px-1.5 py-0 text-[10px] font-medium"
      >
        <CheckCheck class="size-2.5 text-muted-foreground" />
        Decided
      </Badge>
    {/if}
  {/snippet}
</PaletteRow>
