<script lang="ts">
  import type {
    GetPageQuery,
    GetQueryReturnType,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { ConversationCore } from "./conversationCore.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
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
    toAgentRow,
    toCompactionRow,
  } from "$lib/components/agents/model";
  import { ZeroVirtualListTailed } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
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
  const listContextParams = $derived({ conversationId });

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
  {#snippet children(event: AgentEventRow)}
    {@const compaction = toCompactionRow(event)}

    {#if compaction !== null}
      <ContextCompactionRow row={compaction} working={core.turnPhase === "working"} />
    {:else}
      {@const row = toAgentRow(event, chatOverrides)}

      {#if row !== null}
        {@const isAssistant = row.message.role === "assistant"}

        <MessageKit.Root
          data-permalink-ring=""
          class={cn(
            "mx-auto flex w-full max-w-3xl isolate flex-col gap-2 rounded-2xl px-0 pb-12 md:px-6",
            isAssistant ? "items-start" : "items-end",
          )}
        >
          {#if isAssistant}
            <AssistantMessage
              {core}
              message={row.message}
              renderedFrom={row.source}
              meta={row.meta}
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
    <p class="p-8 text-center text-muted-foreground">That message is no longer available.</p>
  {/snippet}
</ZeroVirtualListTailed>
