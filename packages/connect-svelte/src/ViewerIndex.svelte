<script lang="ts">
  import type {
    ViewConversationPage,
    ViewerAnchor,
    ViewerListTarget,
    ViewerPagesQuery,
  } from "./types";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import PostPreviewSkeleton from "@reintersect/ui/components/PostPreviewSkeleton";
  import ViewerError from "./ViewerError.svelte";
  import ViewerPostCard from "./ViewerPostCard.svelte";
  import ViewerVirtualList from "./ViewerVirtualList.svelte";
  import { conversationRowId, conversationRun } from "./viewerPages";
  import { scrollPageToTop } from "./viewerScroller";

  interface Props {
    conversations: ViewerPagesQuery<ViewConversationPage>;
    restore: ViewerAnchor | null;
    conversationHref: (postId: string) => string;
    onAnchor: (anchor: ViewerAnchor) => void;
  }

  const { conversations, restore, conversationHref, onAnchor }: Props = $props();

  const CARD_ESTIMATE_PX = 320;
  const SKELETON_CARDS = [0, 1, 2];

  const run = $derived(
    conversations.data === undefined ? undefined : conversationRun(conversations.data.pages),
  );
  const target = $derived<ViewerListTarget | null>(
    restore === null ? null : { key: restore.id, placement: "offset", offset: restore.offset },
  );
</script>

{#snippet skeletonCards()}
  {#each SKELETON_CARDS as card (card)}
    <PostPreviewSkeleton />
  {/each}
{/snippet}

<section
  class="flex flex-col"
  data-testid="connect-viewer-index"
  {@attach restore === null && scrollPageToTop}
>
  {#if run !== undefined && run.rows.length > 0}
    <ViewerVirtualList
      {run}
      paging={conversations}
      keyOf={({ id }) => id}
      idOf={conversationRowId}
      estimateSize={CARD_ESTIMATE_PX}
      {target}
      {onAnchor}
      skeleton={skeletonCards}
    >
      {#snippet row(conversation)}
        <ViewerPostCard {conversation} href={conversationHref(conversation.id)} />
      {/snippet}
    </ViewerVirtualList>
  {:else if conversations.isError}
    <ViewerError
      line={m.connect_viewer_load_failed()}
      onRetry={() => void conversations.refetch()}
    />
  {:else if run === undefined}
    <div class="flex flex-col" aria-busy="true" data-testid="connect-viewer-index-loading">
      {@render skeletonCards()}
    </div>
  {:else}
    <div
      class="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center"
      data-testid="connect-viewer-empty"
    >
      <span
        class="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
        aria-hidden="true"
      >
        <MessagesSquare class="size-4" />
      </span>
      <p class="max-w-xs text-pretty text-sm text-muted-foreground">{m.connect_viewer_empty()}</p>
    </div>
  {/if}
</section>
