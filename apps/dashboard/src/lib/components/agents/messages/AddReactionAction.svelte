<script lang="ts">
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, MessageKit, Popover } from "@reintersect/ui";
  import MessageBoardPostReactionPicker from "$lib/components/teams/MessageBoardPostReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { addAgentMessageReaction } from "./messageReactions";

  interface Props {
    conversationId: string;
    messageId: string;
    interactive?: boolean;
    open?: boolean;
  }

  let { conversationId, messageId, interactive = false, open = $bindable(false) }: Props = $props();

  const z = useZero();
</script>

<MessageKit.Action delayDuration={700} tooltipEnabled={interactive && !open}>
  {#snippet tooltip()}
    <p>{m.common_actions_add_a_reaction()}</p>
  {/snippet}
  <MessageBoardPostReactionPicker
    bind:open
    onReactionSelect={(emoji) =>
      addAgentMessageReaction({
        z,
        conversationId,
        messageId,
        emoji,
        source: "reaction_picker",
      })}
  >
    <Popover.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class="h-8 w-8"
          aria-label={m.common_actions_add_reaction()}
        >
          <SmilePlus class="h-4 w-4" />
        </Button>
      {/snippet}
    </Popover.Trigger>
  </MessageBoardPostReactionPicker>
</MessageKit.Action>
