<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { JSONContent } from "@tiptap/core";
  import type {
    GetPageQuery,
    GetQueryReturnType,
    GetSingleQuery,
    ZeroVirtualListController,
  } from "$lib/components/zero";
  import type { AgentEventRow, AgentStartRow } from "./agentRow";
  import type { MessageAuthor } from "./eventsToChatMessages";
  import type { MessageFeedbackApi } from "./useMessageFeedback.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn, MessageKit } from "@reintersect/ui";
  import {
    AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
    getAgentConversationEventPageQuery,
    queries,
  } from "@reintersect/zero";
  import { ZeroVirtualListTailed } from "$lib/components/zero";
  import AssistantMessage from "./AssistantMessage.svelte";
  import {
    agentEventKey,
    agentEventStartRow,
    chatOverridesByMessageId,
    toAgentRow,
  } from "./agentRow";
  import UserMessage from "./UserMessage.svelte";

  const AGENT_MESSAGE_ITEM_SIZE = 480;
  const MOUNT_OVERSCAN = 1;
  const SETTLED_OVERSCAN = 5;
  const SETTLED_OVERSCAN_DELAY_MS = 250;

  interface Props {
    conversationId: string | undefined;
    scroller: HTMLElement | null;
    tailRows: readonly AgentEventRow[];
    endInset: number;
    permalinkID: string | null;
    chat: Chat<AgentUIMessage>;
    uiMessages: AgentUIMessage[];
    lastUserMessageId: string | undefined;
    lastAssistantMessageId: string | undefined;
    lastMessageId: string | undefined;
    turnSettled: boolean;
    showUserAuthors?: boolean;
    selfAuthor?: MessageAuthor;
    myMemberId?: string;
    feedbackApi: MessageFeedbackApi;
    onRegenerate: (assistantMessageId: string) => void;
    onResendEdit: (options: { content: JSONContent; userMessageId: string }) => Promise<boolean>;
    reactionsEnabled?: boolean;
    controller?: ZeroVirtualListController<AgentEventRow>;
  }

  let {
    conversationId,
    scroller,
    tailRows,
    endInset,
    permalinkID,
    chat,
    uiMessages,
    lastUserMessageId,
    lastAssistantMessageId,
    lastMessageId,
    turnSettled,
    showUserAuthors = false,
    selfAuthor,
    myMemberId,
    feedbackApi,
    onRegenerate,
    onResendEdit,
    reactionsEnabled = false,
    controller = $bindable(),
  }: Props = $props();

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

  const chatOverrides = $derived(chatOverridesByMessageId(tailRows));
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
  {listContextParams}
  {getPageQuery}
  {getSingleQuery}
  toStartRow={agentEventStartRow}
  getRowKey={agentEventKey}
  {tailRows}
  {endInset}
  {permalinkID}
  pageSize={AGENT_CONVERSATION_EVENTS_PAGE_SIZE}
  itemSize={AGENT_MESSAGE_ITEM_SIZE}
  overscan={listOverscan}
>
  {#snippet children(event: AgentEventRow)}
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
            message={row.message}
            {chat}
            isLastMessage={row.messageId === lastMessageId}
            renderedFrom={row.source}
            {turnSettled}
            isLastAssistantMessage={row.messageId === lastAssistantMessageId}
            meta={row.meta}
            {feedbackApi}
            {onRegenerate}
            messages={uiMessages}
            {conversationId}
            {reactionsEnabled}
          />
        {:else}
          <UserMessage
            message={row.message}
            {turnSettled}
            isLastUserMessage={row.messageId === lastUserMessageId}
            meta={row.meta}
            showAuthor={showUserAuthors}
            {selfAuthor}
            {myMemberId}
            {onResendEdit}
            {conversationId}
            {reactionsEnabled}
          />
        {/if}
      </MessageKit.Root>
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
