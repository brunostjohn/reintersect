<script module lang="ts">
  import type { ViewerChatRowView, ViewerPaging } from "@reintersect/connect-svelte/types";
  import { CHAT_ROW_ESTIMATE_PX, chatMessageRowId } from "@reintersect/connect-svelte/chat";

  const SNAPSHOT_PAGING: ViewerPaging = {
    isFetchingPreviousPage: false,
    isFetchingNextPage: false,
    isFetchPreviousPageError: false,
    isFetchNextPageError: false,
    fetchPreviousPage: () => Promise.resolve(),
    fetchNextPage: () => Promise.resolve(),
  };

  const rowKey = ({ key }: ViewerChatRowView) => key;

  const rowId = (row: ViewerChatRowView) =>
    row.kind === "message" ? chatMessageRowId(row.message.id) : `chat-item-${row.key}`;
</script>

<script lang="ts">
  import type { PublicLinkWire } from "$lib/publicLinks/types";
  import ViewerVirtualList from "@reintersect/connect-svelte/components/ViewerVirtualList";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { HashMap, Option } from "effect";
  import { page } from "$app/state";
  import { Mounted } from "$lib/mounted.svelte";
  import { conversationTarget } from "$lib/publicLinks/chatMessages/conversationTarget";
  import { conversationEvents, conversationRows } from "$lib/publicLinks/chatMessages/messageView";
  import PublicChatRow from "./PublicChatRow.svelte";
  import PublicConversationHeader from "./PublicConversationHeader.svelte";
  import PublicOutcome from "./PublicOutcome.svelte";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "chatConversation" }>;
  }

  const { link }: Props = $props();

  const mounted = new Mounted();

  let hydrated = $state(false);

  $effect(() => {
    hydrated = true;
  });

  const { payload } = $derived(link);
  const whole = $derived(payload.shape === "whole" ? payload : null);
  const rows = $derived(
    whole === null
      ? []
      : conversationRows({ postId: whole.card.id, opening: whole.opening, items: whole.items }),
  );
  const run = $derived({ rows, provenStart: true, provenEnd: true });
  const events = $derived(conversationEvents(whole?.items ?? []));
  const target = $derived(mounted.current ? conversationTarget({ url: page.url, rows }) : null);
</script>

{#snippet rowSkeleton()}
  <div class="flex gap-3 px-2 pt-3" aria-hidden="true">
    <Skeleton class="size-8 shrink-0 rounded-full" />
    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <Skeleton class="h-4 w-32" />
      <Skeleton class="h-4 w-11/12" />
    </div>
  </div>
{/snippet}

<div
  class="flex min-w-0 flex-col gap-8"
  data-testid="public-conversation"
  data-shape={payload.shape}
>
  <PublicConversationHeader card={payload.card} showMessageCount={whole !== null} />
  <PublicOutcome card={payload.card} detailed={whole === null} />

  {#if whole !== null && rows.length > 0}
    <section
      class="flex min-w-0 flex-col"
      aria-label={m.public_links_viewer_messages_label()}
      data-testid="public-conversation-messages"
    >
      {#if whole.omitted > 0}
        <p
          class="pt-3 text-[13px] leading-5 text-muted-foreground"
          data-testid="public-conversation-omitted"
        >
          {m.public_links_viewer_omitted({ count: whole.omitted })}
        </p>
      {/if}

      <div class="-mx-2 min-w-0">
        <ViewerVirtualList
          {run}
          paging={SNAPSHOT_PAGING}
          keyOf={rowKey}
          idOf={rowId}
          estimateSize={CHAT_ROW_ESTIMATE_PX}
          {target}
          skeleton={rowSkeleton}
        >
          {#snippet row(current, previous)}
            <PublicChatRow
              row={current}
              {previous}
              event={Option.getOrUndefined(HashMap.get(events, current.key))}
              local={hydrated}
            />
          {/snippet}
        </ViewerVirtualList>
      </div>
    </section>
  {/if}
</div>
