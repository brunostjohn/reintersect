<script lang="ts">
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { type Emoji } from "@reintersect/ui/emojiPicker";
  import { Smile } from "@reintersect/ui/icons";
  import MessageBoardPostReactionPicker from "./MessageBoardPostReactionPicker.svelte";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators } from "@reintersect/backend/zero";

  interface Props {
    comment: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
    onSubmitReaction?: (e: Emoji) => void;
  }

  const { comment, onSubmitReaction }: Props = $props();

  const shouldDisable = false;
  let reactionPickerOpen = $state(false);
  const handlePressAddReaction = () => {
    //
  };

  const z = useZero();
  const handleSubmitReaction = async (e: Emoji) => {
    reactionPickerOpen = false;
    z.mutate(
      mutators.commentReaction.create({
        emoji: e.skins[0].native,
        commentId: comment.id,
        id: createId(),
      })
    );
    onSubmitReaction?.(e);
  };
</script>

<div class="mr-1 flex items-center">
  <!-- <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...mergeProps(props, {
              onclick: createNonPropagatingHandler(handlePressAddReply),
            })}
            variant="ghost"
            disabled={shouldDisable}
            class="aspect-square h-fit w-fit rounded-full p-2 text-muted-foreground transition-colors hover:text-primary"
          >
            <MessageCircle class="!size-5" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
        <p>Add a reply</p>
      </Tooltip.Content>
    </Tooltip.Root> -->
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
                disabled={shouldDisable}
                class={cn(
                  "aspect-square h-fit w-fit rounded-full p-1 transition-colors hover:text-primary",
                  reactionPickerOpen ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Smile class="!size-4" />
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
