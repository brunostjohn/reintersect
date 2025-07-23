<script lang="ts">
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Smile } from "@reintersect/ui/icons";
  import MessageBoardPostReactionPicker from "../teams/MessageBoardPostReactionPicker.svelte";
  import { Button, cn, mergeProps, Popover } from "@reintersect/ui";

  interface Props {
    messageId: string;
    open?: boolean;
  }
  let { messageId, open = $bindable(false) }: Props = $props();

  const handlePressAddReaction = () => {};
</script>

<MessageBoardPostReactionPicker bind:open>
  <Popover.Trigger>
    {#snippet child({ props: popoverProps })}
      <Button
        {...mergeProps(popoverProps, {
          onclick: createNonPropagatingHandler(handlePressAddReaction),
        })}
        variant="ghost"
        disabled={false}
        class={cn(
          "hover:text-primary aspect-square h-fit w-fit rounded-full p-1 transition-colors",
          open ? "text-primary" : "text-muted-foreground"
        )}
      >
        <Smile class="!size-4" />
      </Button>
    {/snippet}
  </Popover.Trigger>
</MessageBoardPostReactionPicker>
