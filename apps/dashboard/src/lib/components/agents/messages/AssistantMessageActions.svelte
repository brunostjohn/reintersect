<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, MessageKit, useIsPhone } from "@reintersect/ui";
  import { isPendingClientToolPart } from "$lib/components/agents/hooks";
  import { type ConversationMessageMeta, getMessageText } from "$lib/components/agents/model";
  import { testIdProps } from "$lib/utils";
  import AddReactionAction from "./AddReactionAction.svelte";
  import { canRegenerateMessage } from "./canRegenerate";
  import MessageCopyButton from "./MessageCopyButton.svelte";
  import MessageFeedbackActions from "./MessageFeedbackActions.svelte";

  interface Props {
    core: ConversationCore;
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
    interactive?: boolean;
  }

  const { core, message, meta, interactive = false }: Props = $props();

  const chat = $derived(core.session.chat);
  const isLastMessage = $derived(message.id === core.tail.lastRenderedMessage?.id);
  const turnSettled = $derived(core.turnSettled);
  const feedbackApi = $derived(core.feedbackApi);
  const onRegenerate = $derived(core.turnRewrite.regenerate);
  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);

  let reactionPickerOpen = $state(false);
  let feedbackReasonOpen = $state(false);

  const isPhone = useIsPhone();

  const addReactionConversationId = $derived.by(() => {
    if (!reactionsEnabled || conversationId === undefined) return undefined;
    if (meta === undefined || (meta.reactions?.length ?? 0) > 0) return undefined;
    if (isPhone.current) return undefined;

    return conversationId;
  });

  const isPlaceholder = $derived(
    message.parts.length === 1 && message.parts[0]?.type === "step-start",
  );
  const isAwaitingUser = $derived(message.parts.some(isPendingClientToolPart));
  const canRegenerate = $derived(
    canRegenerateMessage({
      message,
      lastAssistantMessageId: core.tail.lastAssistantMessageId,
      turnSettled,
      latestTurnCompacted: core.latestTurnCompacted,
    }),
  );

  const copyText = () => getMessageText(message);
</script>

<MessageKit.Actions
  {...testIdProps("assistantMessageActions")}
  class={cn(
    "-ml-2.5 mt-4 flex gap-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100",
    (reactionPickerOpen || feedbackReasonOpen || (isLastMessage && turnSettled)) && "opacity-100",
    (message.parts.length === 0 ||
      isPlaceholder ||
      isAwaitingUser ||
      (isLastMessage && !turnSettled)) &&
      "pointer-events-none opacity-0 group-hover:opacity-0 [@media(hover:none)]:opacity-0",
  )}
>
  <MessageCopyButton text={copyText} tooltipEnabled={interactive} />

  <MessageFeedbackActions
    assistantMessageId={message.id}
    feedback={meta?.feedback}
    api={feedbackApi}
    {interactive}
    bind:open={feedbackReasonOpen}
  />

  {#if addReactionConversationId !== undefined}
    <AddReactionAction
      conversationId={addReactionConversationId}
      messageId={message.id}
      {interactive}
      bind:open={reactionPickerOpen}
    />
  {/if}
  {#if canRegenerate}
    <MessageKit.Action delayDuration={700} tooltipEnabled={interactive}>
      {#snippet tooltip()}
        <p>{m.agents_activity_message_regenerate()}</p>
      {/snippet}
      <Button
        variant="ghost"
        size="icon"
        class="h-8 w-8"
        aria-label={m.agents_activity_message_regenerate()}
        disabled={chat.status !== "ready"}
        onclick={() => onRegenerate(message.id)}
      >
        <RefreshCwIcon class="h-4 w-4" />
      </Button>
    </MessageKit.Action>
  {/if}
</MessageKit.Actions>
