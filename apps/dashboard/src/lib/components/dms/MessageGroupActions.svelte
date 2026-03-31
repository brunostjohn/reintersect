<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import Smile from "@lucide/svelte/icons/smile";
  import { Button, cn, mergeProps, Popover } from "@reintersect/ui";
  import MessageBoardPostReactionPicker from "$lib/components/teams/MessageBoardPostReactionPicker.svelte";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface Props {
    messageId: string;
    open?: boolean;
    createReaction: (messageId: string, reaction: string) => void;
  }
  let { messageId, open = $bindable(false), createReaction }: Props = $props();

  const handlePressAddReaction = () => {};
  const onSelectEmoji = ({ skins: [{ native }] }: Emoji) => {
    createReaction(messageId, native);
  };
</script>

<MessageBoardPostReactionPicker bind:open onEmojiClick={onSelectEmoji}>
  <Popover.Trigger>
    {#snippet child({ props: popoverProps })}
      <Button
        {...mergeProps(popoverProps, {
          onclick: createNonPropagatingHandler(handlePressAddReaction),
        })}
        variant="ghost"
        disabled={false}
        class={cn(
          "aspect-square h-fit w-fit rounded-full p-1 transition-colors hover:text-primary",
          open ? "text-primary" : "text-muted-foreground"
        )}
      >
        <Smile class="!size-4" />
      </Button>
    {/snippet}
  </Popover.Trigger>
</MessageBoardPostReactionPicker>
