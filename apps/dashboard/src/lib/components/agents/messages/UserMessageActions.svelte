<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { ConversationMessageMeta } from "$lib/components/agents/model";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import { getUserContent } from "@reintersect/background-jobs/ai";
  import { m } from "@reintersect/copy/messages";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { Button, cn, MessageKit, Timestamp, useIsPhone } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";
  import AddReactionAction from "./AddReactionAction.svelte";
  import MessageCopyButton from "./MessageCopyButton.svelte";

  interface Props {
    core: ConversationListCore;
    message: AgentUIMessage;
    meta?: ConversationMessageMeta;
    canEdit: boolean;
    interactive: boolean;
    onEdit: () => void;
    class?: string;
  }

  const { core, message, meta, canEdit, interactive, onEdit, class: className }: Props = $props();

  const conversationId = $derived(core.conversationId);
  const reactionsEnabled = $derived(core.reactionsEnabled);

  let reactionPickerOpen = $state(false);

  const isPhone = useIsPhone();

  const addReactionConversationId = $derived.by(() => {
    if (!reactionsEnabled || conversationId === undefined) return undefined;
    if (meta === undefined || (meta.reactions?.length ?? 0) > 0) return undefined;
    if (isPhone.current) return undefined;

    return conversationId;
  });

  const copyText = () => {
    const content = getUserContent(message);

    return content ? contentToPlainText(content, "agentPrompt") : "";
  };
</script>

<MessageKit.Actions
  {...testIdProps("userMessageActions")}
  class={cn(
    "flex items-center gap-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100",
    reactionPickerOpen && "opacity-100",
    className,
  )}
>
  {#if meta}
    <Timestamp time={meta.createdAt} live={interactive} class="mr-1.5" />
  {/if}
  <MessageCopyButton text={copyText} tooltipEnabled={interactive} />

  {#if addReactionConversationId !== undefined}
    <AddReactionAction
      conversationId={addReactionConversationId}
      messageId={message.id}
      {interactive}
      bind:open={reactionPickerOpen}
    />
  {/if}

  {#if canEdit}
    <MessageKit.Action delayDuration={700} tooltipEnabled={interactive}>
      {#snippet tooltip()}
        <p>{m.common_actions_edit()}</p>
      {/snippet}
      <Button
        variant="ghost"
        size="icon"
        class="h-8 w-8"
        aria-label={m.common_actions_edit()}
        onclick={onEdit}
      >
        <PencilIcon class="h-4 w-4" />
      </Button>
    </MessageKit.Action>
  {/if}
</MessageKit.Actions>
