<script lang="ts">
  import type {
    GetPageQuery,
    GetQueryReturnType,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { ConversationListCore } from "./types.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { transcriptSegmentKey } from "@reintersect/database/agentTranscript";
  import { Skeleton } from "@reintersect/ui";
  import {
    AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
    getAgentConversationEventPageQuery,
    queries,
  } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import {
    type AgentEventRow,
    type AgentStartRow,
    agentEventKey,
    agentEventStartRow,
    agentTurnEndKey,
    compareAgentRows,
    estimateAgentRowSize,
    loadedFooterLayouts,
    nextPendingCompactionExpiry,
    toCompactionRow,
  } from "$lib/components/agents/model";
  import AgentRow from "$lib/components/agents/rows/AgentRow.svelte";
  import { TurnHover } from "$lib/components/agents/turns/turnHover.svelte";
  import { ZeroVirtualListTailed } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAssetDeepLink } from "$lib/hooks/useAssetDeepLink.svelte";

  const AGENT_MESSAGE_ITEM_SIZE = 40;
  const AGENT_LOOKAHEAD_VIEWPORTS = 4;
  const MOUNT_OVERSCAN = 1;
  const SETTLED_OVERSCAN = 12;
  const SETTLED_OVERSCAN_DELAY_MS = 250;

  interface Props {
    core: ConversationListCore;
    scroller: HTMLElement | null;
    endInset: number;
    permalinks?: boolean;
    messageActions?: boolean;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  let {
    core,
    scroller,
    endInset,
    permalinks = true,
    messageActions = true,
    controller = $bindable(),
  }: Props = $props();

  const permalink = usePermalinkHash(() => "agentMessage");

  if (untrack(() => permalinks)) useAssetDeepLink({ source: "agent_chat" });

  const conversationId = $derived(core.conversationId);
  const permalinkID = $derived(permalinks ? permalink.id : null);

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

  const isTailRowRetired = ({ assistantSegment }: AgentEventRow) => {
    if (assistantSegment == null) return true;

    const { assistantMessageId, anchor } = assistantSegment;

    if (assistantMessageId !== core.turns.lastAssistantMessageId) return true;

    const persisted = core.turns.view(assistantMessageId).summary?.lastSegment?.anchor;

    if (persisted === undefined || anchor > persisted) return true;

    const persistedKey = transcriptSegmentKey(assistantMessageId, persisted);

    return Option.isSome(
      Array.findLast(controller?.loadedRows ?? [], (row) => agentEventKey(row) === persistedKey),
    );
  };

  const footerLayouts = $derived(loadedFooterLayouts(controller?.loadedRows ?? []));
  const hover = new TurnHover();

  $effect(() => () => hover.dispose());

  const estimateRowSize = (row: AgentEventRow) =>
    estimateAgentRowSize(row, {
      activeMessageId: core.turnSettled ? undefined : core.turns.lastAssistantMessageId,
      footerLayout: (messageId) => footerLayouts.get(messageId),
    });

  const listContextParams = $derived({ conversationId });

  let compactionNowMs = $state(Date.now());
  const nextCompactionExpiry = $derived(
    core.turnPhase === "working"
      ? nextPendingCompactionExpiry({
          rows: (controller?.loadedRows ?? []).map(toCompactionRow),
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
  compareRows={compareAgentRows}
  groupEndKey={agentTurnEndKey}
  {estimateRowSize}
  {isTailRowRetired}
  tailRows={core.turns.listTailRows}
  {endInset}
  {permalinkID}
  pageSize={AGENT_CONVERSATION_EVENTS_PAGE_SIZE}
  lookaheadViewports={AGENT_LOOKAHEAD_VIEWPORTS}
  itemSize={AGENT_MESSAGE_ITEM_SIZE}
  overscan={listOverscan}
>
  {#snippet children(event: AgentEventRow, _index, _previousEvent, nextEvent)}
    <AgentRow
      {core}
      {event}
      {nextEvent}
      {controller}
      {permalinkID}
      {messageActions}
      nowMs={Math.max(compactionNowMs, Date.now())}
      {footerLayouts}
      {hover}
    />
  {/snippet}

  {#snippet edgeIndicator()}
    <div class="flex justify-center py-4">
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    </div>
  {/snippet}

  {#snippet listSkeleton()}
    <div
      role="status"
      class="mx-auto w-full max-w-3xl space-y-12 py-4 md:px-[var(--agent-row-inset,1.5rem)]"
      aria-label={m.common_status_loading()}
    >
      {#each [0, 1] as turn (turn)}
        <div aria-hidden="true" class="space-y-8">
          <Skeleton class="ml-auto h-11 w-3/5 rounded-3xl" />
          <div class="space-y-3">
            <Skeleton class="h-4 w-4/5" />
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-2/3" />
          </div>
        </div>
      {/each}
    </div>
  {/snippet}

  {#snippet error()}
    <p role="alert" class="p-8 text-center text-muted-foreground">
      {m.agents_messages_load_failed()}
    </p>
  {/snippet}

  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">
      {m.agents_conversation_permalink_not_found()}
    </p>
  {/snippet}
</ZeroVirtualListTailed>
