<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationMessageMeta } from "./eventsToChatMessages";
  import type { MessageFeedbackApi } from "./useMessageFeedback.svelte";
  import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";
  import { Button, cn, MessageKit, useIsPhone } from "@reintersect/ui";
  import { isPendingClientToolPart } from "$lib/components/agents/useClientTools.svelte";
  import { getMessageText } from "$lib/components/agents/utils";
  import { testIdProps } from "$lib/utils";
  import AddReactionAction from "./AddReactionAction.svelte";
  import MessageCopyButton from "./MessageCopyButton.svelte";
  import MessageFeedbackActions from "./MessageFeedbackActions.svelte";

  interface Props {
    message: AgentUIMessage;
    chat: Chat<AgentUIMessage>;
    isLastMessage: boolean;
    meta?: ConversationMessageMeta;
    isLastAssistantMessage?: boolean;
    turnSettled?: boolean;
    feedbackApi: MessageFeedbackApi;
    onRegenerate: (assistantMessageId: string) => void;
    interactive?: boolean;
    conversationId?: string;
    reactionsEnabled?: boolean;
  }

  const {
    message,
    chat,
    isLastMessage,
    meta,
    isLastAssistantMessage = false,
    turnSettled = false,
    feedbackApi,
    onRegenerate,
    interactive = false,
    conversationId,
    reactionsEnabled = false,
  }: Props = $props();

  let reactionPickerOpen = $state(false);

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

  const canRegenerate = $derived(isLastAssistantMessage && turnSettled && !isAwaitingUser);

  const copyText = () => getMessageText(message);
</script>

<MessageKit.Actions
  {...testIdProps("assistantMessageActions")}
  class={cn(
    "-ml-2.5 mt-4 flex gap-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 has-[:focus-visible]:opacity-100",
    (reactionPickerOpen || (isLastMessage && turnSettled)) && "opacity-100",
    (message.parts.length === 0 ||
      isPlaceholder ||
      isAwaitingUser ||
      (isLastMessage && !turnSettled)) &&
      "pointer-events-none opacity-0 group-hover:opacity-0",
  )}
>
  <MessageCopyButton text={copyText} tooltipEnabled={interactive} />

  <MessageFeedbackActions
    assistantMessageId={message.id}
    feedback={meta?.feedback}
    api={feedbackApi}
    {interactive}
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
        <p>Regenerate</p>
      {/snippet}
      <Button
        variant="ghost"
        size="icon"
        class="h-8 w-8"
        aria-label="Regenerate"
        disabled={chat.status !== "ready"}
        onclick={() => onRegenerate(message.id)}
      >
        <RefreshCwIcon class="h-4 w-4" />
      </Button>
    </MessageKit.Action>
  {/if}
</MessageKit.Actions>
