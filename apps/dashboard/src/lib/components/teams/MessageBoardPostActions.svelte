<script lang="ts">
  import { goto } from "$app/navigation";
  import { queries, type InferOutput } from "$lib/backendClient";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Button, cn, mergeProps, Popover, Tooltip, type Emoji } from "@reintersect/ui";
  import { MessageCircle, Smile } from "@reintersect/ui/icons";
  import MessageBoardPostReactionPicker from "./MessageBoardPostReactionPicker.svelte";
  import { createMutation } from "@tanstack/svelte-query";
  import { reactiveQueryArgs } from "$lib/hooks";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending?: true;
    };
    teamSlug: string;
    onSubmitReaction?: (e: Emoji) => void;
  }

  const { post, teamSlug, onSubmitReaction }: Props = $props();

  const shouldDisable = $derived(post.pending);

  const handlePressAddReply = async () => {
    await goto(`/circles/${teamSlug}/messageBoard/${post.id}`, {
      state: {
        focusReply: true,
      },
    });
  };

  let reactionPickerOpen = $state(false);
  const handlePressAddReaction = () => {
    //
  };

  const reactionMutationOptions = $derived(
    queries
      .team({ slug: teamSlug })
      .messageBoardPost({ postId: post.id })
      .reaction.post.mutationOptions()
  );
  const reactionMutation = createMutation(reactiveQueryArgs(() => reactionMutationOptions));

  const handleSubmitReaction = async (e: Emoji) => {
    reactionPickerOpen = false;
    await $reactionMutation.mutateAsync({ emoji: e.skins[0].native });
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
          disabled={shouldDisable}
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
                disabled={shouldDisable}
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
