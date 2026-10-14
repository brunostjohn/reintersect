<script lang="ts">
  import type {
    ViewChatPage,
    ViewerAnchor,
    ViewerListEntry,
    ViewerListTarget,
    ViewerPagesQuery,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import ViewerChatRow from "./ViewerChatRow.svelte";
  import ViewerChatSkeleton from "./ViewerChatSkeleton.svelte";
  import ViewerError from "./ViewerError.svelte";
  import ViewerVirtualList from "./ViewerVirtualList.svelte";
  import {
    CHAT_ROW_ESTIMATE_PX,
    chatRowFacts,
    chatRowId,
    chatRowKey,
    chatRun,
    chatTargetKey,
    chatTopicKeys,
  } from "./viewerChat";
  import { provideViewerChatJump } from "./viewerChatJump";

  interface Props {
    chat: ViewerPagesQuery<ViewChatPage>;
    target?: string | null;
    restore?: ViewerAnchor | null;
    entry?: ViewerListEntry;
    topics?: boolean;
    onAnchor?: (anchor: ViewerAnchor) => void;
    class?: string;
  }

  const {
    chat,
    target = null,
    restore = null,
    entry = "end",
    topics = true,
    onAnchor,
    class: className,
  }: Props = $props();

  const NO_TOPICS: ReadonlySet<string> = new Set();

  let jumped = $state.raw<ViewerListTarget | null>(null);

  const run = $derived(chat.data === undefined ? undefined : chatRun(chat.data.pages));
  const topicKeys = $derived(
    run === undefined || !topics ? NO_TOPICS : chatTopicKeys(Array.map(run.rows, chatRowFacts)),
  );
  const linkedKey = $derived(
    run === undefined || target === null ? null : Option.getOrNull(chatTargetKey(run.rows, target)),
  );
  const linked = $derived<ViewerListTarget | null>(
    linkedKey === null ? null : { key: linkedKey, placement: "center" },
  );
  const restorable = $derived(
    run !== undefined && Array.some(run.rows, ({ id }) => id === restore?.id),
  );
  const restored = $derived<ViewerListTarget | null>(
    restore !== null && restorable
      ? { key: restore.id, placement: "offset", offset: restore.offset }
      : null,
  );

  provideViewerChatJump({
    jump: (messageId) => {
      const key = Option.flatMap(Option.fromNullable(run), ({ rows }) =>
        chatTargetKey(rows, messageId),
      );
      if (Option.isNone(key)) return false;

      jumped = { key: key.value, placement: "center" };
      return true;
    },
  });
</script>

{#snippet skeleton()}
  <ViewerChatSkeleton />
{/snippet}

{#if run !== undefined && run.rows.length > 0}
  <div class={cn("flex flex-col", className)} data-testid="connect-viewer-chat-list">
    <ViewerVirtualList
      {run}
      paging={chat}
      keyOf={chatRowKey}
      idOf={chatRowId}
      estimateSize={CHAT_ROW_ESTIMATE_PX}
      target={jumped ?? restored ?? linked}
      {entry}
      {onAnchor}
      {skeleton}
    >
      {#snippet row(current, previous)}
        <ViewerChatRow row={current} {previous} topic={topicKeys.has(current.id)} />
      {/snippet}
    </ViewerVirtualList>
  </div>
{:else if run !== undefined}
  <p
    class="my-auto px-2 py-10 text-center text-sm text-muted-foreground"
    data-testid="connect-viewer-chat-empty"
  >
    {m.connect_viewer_chat_empty()}
  </p>
{:else if chat.isError}
  <div class="my-auto px-2 py-6">
    <ViewerError line={m.connect_viewer_chat_load_failed()} onRetry={() => void chat.refetch()} />
  </div>
{:else}
  <div aria-busy="true" data-testid="connect-viewer-chat-loading">
    <ViewerChatSkeleton />
  </div>
{/if}
