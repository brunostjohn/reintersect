<script lang="ts">
  import { goto } from "$app/navigation";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { type Emoji } from "@reintersect/ui/emojiPicker";
  import { MessageCircle, Smile } from "@reintersect/ui/icons";
  import MessageBoardPostReactionPicker from "./MessageBoardPostReactionPicker.svelte";
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    post: ThisPostResult;
    teamSlug: string;
    onSubmitReaction?: (e: Emoji) => void;
  }

  const { post, teamSlug, onSubmitReaction }: Props = $props();

  const handlePressAddReply = async () => {
    await goto(`/circles/${teamSlug}/conversation/${post.id}`, {
      state: {
        focusReply: true,
      },
    });
  };

  let reactionPickerOpen = $state(false);
  const handlePressAddReaction = () => {
    //
  };

  const z = useZero();
  const handleSubmitReaction = async (e: Emoji) => {
    reactionPickerOpen = false;
    z.current.mutate.postReaction.create({
      emoji: e.skins[0].native,
      postId: post.id,
      id: createId(),
    });
    onSubmitReaction?.(e);
  };
</script>

<div class="mr-1 flex items-center">
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...mergeProps(props, {
            onclick: createNonPropagatingHandler(handlePressAddReply),
          })}
          variant="ghost"
          class="text-muted-foreground hover:text-primary aspect-square h-fit w-fit rounded-full p-2 transition-colors"
        >
          <MessageCircle class="!size-5" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
      <p>Add a reply</p>
    </Tooltip.Content>
  </Tooltip.Root>
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <MessageBoardPostReactionPicker
          bind:open={reactionPickerOpen}
          onEmojiClick={handleSubmitReaction}
        >
          <Popover.Trigger>
            {#snippet child({ props: popoverProps })}
              <Button
                {...mergeProps(tooltipProps, popoverProps, {
                  onclick: createNonPropagatingHandler(handlePressAddReaction),
                })}
                variant="ghost"
                class={cn(
                  "hover:text-primary aspect-square h-fit w-fit rounded-full p-2 transition-colors",
                  reactionPickerOpen ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Smile class="!size-5" />
              </Button>
            {/snippet}
          </Popover.Trigger>
        </MessageBoardPostReactionPicker>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
      <p>Add a reaction</p>
    </Tooltip.Content>
  </Tooltip.Root>
</div>
