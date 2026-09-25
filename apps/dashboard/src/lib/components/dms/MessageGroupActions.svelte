<script lang="ts">
  import Pencil from "@lucide/svelte/icons/pencil";
  import Smile from "@lucide/svelte/icons/smile";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import MessageBoardPostReactionPicker from "$lib/components/teams/MessageBoardPostReactionPicker.svelte";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface Props {
    messageId: string;
    open?: boolean;
    createReaction: (messageId: string, reaction: string) => void;
    isOwnMessage: boolean;
    onEdit: () => void;
    onDelete: () => void;
  }
  let {
    messageId,
    open = $bindable(false),
    createReaction,
    isOwnMessage,
    onEdit,
    onDelete,
  }: Props = $props();

  const handlePressAddReaction = () => {};
  const onSelectReaction = (reactionKey: string) => {
    createReaction(messageId, reactionKey);
  };

  const actionButtonClass =
    "aspect-square h-fit w-fit rounded-full p-1 text-muted-foreground transition-colors hover:text-primary";
</script>

<div class="flex items-center gap-0.5">
  <Tooltip.Root disabled={open}>
    <Tooltip.Trigger>
      {#snippet child({ props: tooltipProps })}
        <div {...tooltipProps}>
          <MessageBoardPostReactionPicker bind:open onReactionSelect={onSelectReaction}>
            <Popover.Trigger>
              {#snippet child({ props: popoverProps })}
                <Button
                  {...mergeProps(popoverProps, {
                      onclick: createNonPropagatingHandler(handlePressAddReaction),
                    })}
                  variant="ghost"
                  disabled={false}
                  class={cn(actionButtonClass, open && "text-primary")}
                  aria-label={m.common_actions_add_reaction()}
                >
                  <Smile class="!size-4" />
                </Button>
              {/snippet}
            </Popover.Trigger>
          </MessageBoardPostReactionPicker>
        </div>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{m.common_actions_add_reaction()}</Tooltip.Content>
  </Tooltip.Root>

  {#if isOwnMessage}
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <Button
            {...mergeProps(tooltipProps, {
                onclick: createNonPropagatingHandler(onEdit),
              })}
            variant="ghost"
            class={actionButtonClass}
            aria-label={m.dms_edit_message()}
          >
            <Pencil class="!size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.dms_edit_message()}</Tooltip.Content>
    </Tooltip.Root>
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <Button
            {...mergeProps(tooltipProps, {
                onclick: createNonPropagatingHandler(onDelete),
              })}
            variant="ghost"
            class={actionButtonClass}
            aria-label={m.dms_delete_title()}
          >
            <Trash2 class="!size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.dms_delete_title()}</Tooltip.Content>
    </Tooltip.Root>
  {/if}
</div>
