<script lang="ts">
  import type {
    GetPageQuery,
    GetQueryReturnType,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { ConversationCore } from "./conversationCore.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, MessageKit } from "@reintersect/ui";
  import {
    AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
    getAgentConversationEventPageQuery,
    queries,
  } from "@reintersect/zero";
  import { AssistantMessage, UserMessage } from "$lib/components/agents/messages";
  import {
    type AgentEventRow,
    type AgentStartRow,
    agentEventKey,
    agentEventStartRow,
    chatOverridesByMessageId,
    continuationHeadMessageIds,
    isCompactionRowVisible,
    nextPendingCompactionExpiry,
    toAgentRow,
    toCompactionRow,
  } from "$lib/components/agents/model";
  import { ZeroVirtualListTailed } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAssetDeepLink } from "$lib/hooks/useAssetDeepLink.svelte";
  import ContextCompactionRow from "./ContextCompactionRow.svelte";

  const AGENT_MESSAGE_ITEM_SIZE = 480;
  const MOUNT_OVERSCAN = 1;
  const SETTLED_OVERSCAN = 5;
  const SETTLED_OVERSCAN_DELAY_MS = 250;

  interface Props {
    core: ConversationCore;
    scroller: HTMLElement | null;
    endInset: number;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  let { core, scroller, endInset, controller = $bindable() }: Props = $props();

  const permalink = usePermalinkHash(() => "agentMessage");
  useAssetDeepLink({ source: "agent_chat" });

  const conversationId = $derived(core.conversationId);

  const getPageQuery: GetPageQuery<AgentEventRow, AgentStartRow> = ({ limit, start, dir }) => ({
    query: getAgentConversationEventPageQuery({
      conversationId: conversationId ?? "",
      limit,
      start,
      dir,
    }) as unknown as GetQueryReturnType<AgentEventRow>,
    options: { enabled: conversationId !== undefined, ttl: "5m" },
  });

  const getSingleQuery: GetSingleQuery<AgentEventRow> = ({ id }) => ({
    query: queries.ai.conversationEventByMessageId({
      conversationId: conversationId ?? "",
      messageId: id,
    }) as unknown as GetQueryReturnType<AgentEventRow | undefined>,
    options: { enabled: conversationId !== undefined, ttl: "5m" },
  });

  const chatOverrides = $derived(chatOverridesByMessageId(core.tail.tailRows));
  const continuationHeads = $derived(
    continuationHeadMessageIds({ loaded: controller?.loadedRows ?? [], tail: core.tail.tailRows }),
  );

  const listContextParams = $derived({ conversationId });

  let compactionNowMs = $state(Date.now());
  const persistedCompactions = $derived(
    (controller?.loadedRows ?? []).map(toCompactionRow).filter((row) => row !== null),
  );
  const tailCompactions = $derived(
    core.tail.tailRows.map(toCompactionRow).filter((row) => row !== null),
  );
  const nextCompactionExpiry = $derived(
    core.turnPhase === "working"
      ? nextPendingCompactionExpiry({
          rows: [...persistedCompactions, ...tailCompactions],
          nowMs: Math.max(compactionNowMs, Date.now()),
        })
      : null,
  );

  $effect(() => {
    if (nextCompactionExpiry === null) return;

    const timer = setTimeout(
      () => (compactionNowMs = Date.now()),
      Math.max(0, nextCompactionExpiry - Date.now()),
    );

    return () => clearTimeout(timer);
  });

  let listOverscan = $state(MOUNT_OVERSCAN);

  $effect(() => {
    const timer = setTimeout(() => (listOverscan = SETTLED_OVERSCAN), SETTLED_OVERSCAN_DELAY_MS);

    return () => clearTimeout(timer);
  });
</script>

<ZeroVirtualListTailed
  bind:controller
  getScrollElement={() => scroller}
  listDir="forward"
  initialAnchor="end"
  followMotion="damped"
  stationaryReader
  {listContextParams}
  {getPageQuery}
  {getSingleQuery}
  toStartRow={agentEventStartRow}
  getRowKey={agentEventKey}
  tailRows={core.tail.tailRows}
  {endInset}
  permalinkID={permalink.id}
  pageSize={AGENT_CONVERSATION_EVENTS_PAGE_SIZE}
  itemSize={AGENT_MESSAGE_ITEM_SIZE}
  overscan={listOverscan}
>
  {#snippet children(event: AgentEventRow, _index, _previousEvent, nextEvent)}
    {@const compaction = toCompactionRow(event)}
    {@const nowMs = Math.max(compactionNowMs, Date.now())}
    {@const working = core.turnPhase === "working"}

    {#if compaction !== null}
      <ContextCompactionRow
        row={compaction}
        visible={isCompactionRowVisible({ row: compaction, working, nowMs })}
      />
    {:else}
      {@const messageId = event.userMessage?.id ?? event.assistantMessage?.id}
      {@const override = messageId === undefined ? undefined : chatOverrides.get(messageId)}
      {@const row = toAgentRow(
        event,
        override === undefined ? undefined : new Map([[override.id, override]]),
      )}

      {#if row !== null}
        {@const isAssistant = row.message.role === "assistant"}
        {@const continuesBelow = isAssistant && continuationHeads.has(row.messageId)}
        {@const nextCompaction = nextEvent ? toCompactionRow(nextEvent) : null}
        {@const compactSpacing = isCompactionRowVisible({ row: nextCompaction, working, nowMs })}

        <MessageKit.Root
          data-permalink-ring=""
          class={cn(
            "mx-auto flex w-full max-w-3xl isolate flex-col gap-2 rounded-2xl px-0 md:px-6",
            isAssistant ? "items-start" : "items-end",
            compactSpacing || continuesBelow ? "pb-2" : "pb-12",
          )}
        >
          {#if isAssistant}
            <AssistantMessage
              {core}
              message={row.message}
              renderedFrom={row.source}
              meta={row.meta}
              {continuesBelow}
            />
          {:else}
            <UserMessage {core} message={row.message} meta={row.meta} />
          {/if}
        </MessageKit.Root>
      {/if}
    {/if}
  {/snippet}

  {#snippet edgeIndicator()}
    <div class="flex justify-center py-4">
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    </div>
  {/snippet}

  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">
      {m.agents_conversation_permalink_not_found()}
    </p>
  {/snippet}
</ZeroVirtualListTailed>
