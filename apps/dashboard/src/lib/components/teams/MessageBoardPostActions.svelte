<script lang="ts">
  import type { CirclePost } from "$lib/components/teams/types";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import MessageBoardPostReactionPicker from "$lib/components/teams/MessageBoardPostReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface Props {
    post: CirclePost;
    teamSlug: string;
    onSubmitReaction?: (emoji: string) => void;
    viewingInfinite?: boolean;
    hideReply?: boolean;
    live?: boolean;
  }

  const {
    post,
    teamSlug,
    onSubmitReaction,
    viewingInfinite,
    hideReply = false,
    live = true,
  }: Props = $props();

  const circleWritable = useCircleWritable();

  let replyTooltipTrigger = $state<HTMLElement | null>(null);
  let reactionTooltipTrigger = $state<HTMLElement | null>(null);

  const handlePressAddReply = async () => {
    await goto(resolve(`/circles/${teamSlug}/conversation/${post.id}`), {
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
  const handleSubmitReaction = (emoji: string) => {
    reactionPickerOpen = false;
    analytics.capture("post_reaction_selected", {
      action: "add",
      target_circle_id: post.teamId,
      emoji,
      post_id: post.id,
      source: "reaction_picker",
    });
    z.mutate(
      mutators.postReaction.create({
        emoji,
        postId: post.id,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
    onSubmitReaction?.(emoji);
  };
</script>

{#snippet replyContent()}
  <Tooltip.Content customAnchor={replyTooltipTrigger ?? undefined}>
    <p>{m.circles_post_add_reply()}</p>
  </Tooltip.Content>
{/snippet}

{#snippet replyButton(buttonProps: Record<string, unknown>)}
  <Button
    {...buttonProps}
    variant="ghost"
    bind:ref={replyTooltipTrigger}
    class="aspect-square size-10 rounded-full p-0 text-muted-foreground transition-colors hover:text-primary md:size-auto md:p-2"
  >
    <MessageCircle class="!size-5 md:!size-4" />
  </Button>
{/snippet}

{#snippet reactionButton(buttonProps: Record<string, unknown>)}
  <Button
    {...buttonProps}
    variant="ghost"
    bind:ref={reactionTooltipTrigger}
    class={cn(
      "aspect-square size-10 rounded-full p-0 transition-colors hover:text-primary md:size-auto md:p-2",
      reactionPickerOpen ? "text-primary" : "text-muted-foreground"
    )}
  >
    <SmilePlus class="!size-5 md:!size-4" />
  </Button>
{/snippet}

{#if circleWritable.current}
  <div class="mr-1 flex items-center">
    {#if live}
      <Tooltip.Root delayDuration={700}>
        {#if !hideReply}
          <Tooltip.Trigger>
            {#snippet child({ props })}
              {@render replyButton(
                mergeProps(props, { onclick: createNonPropagatingHandler(handlePressAddReply) })
              )}
            {/snippet}
          </Tooltip.Trigger>
        {/if}
        {#if viewingInfinite}
          <Tooltip.Portal to={document.body}> {@render replyContent()} </Tooltip.Portal>
        {:else if !hideReply}
          {@render replyContent()}
        {/if}
      </Tooltip.Root>
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props: tooltipProps })}
            <MessageBoardPostReactionPicker
              bind:open={reactionPickerOpen}
              teamId={post.teamId}
              onReactionSelect={handleSubmitReaction}
            >
              <Popover.Trigger>
                {#snippet child({ props: popoverProps })}
                  {@render reactionButton(
                    mergeProps(tooltipProps, popoverProps, {
                      onclick: createNonPropagatingHandler(handlePressAddReaction),
                    })
                  )}
                {/snippet}
              </Popover.Trigger>
            </MessageBoardPostReactionPicker>
          {/snippet}
        </Tooltip.Trigger>
        {#if viewingInfinite}
          <Tooltip.Portal to={document.body}> {@render reactionContent()} </Tooltip.Portal>
        {:else}
          {@render reactionContent()}
        {/if}
      </Tooltip.Root>
    {:else}
      {#if !hideReply}
        {@render replyButton({ tabindex: -1, "aria-hidden": true })}
      {/if}
      {@render reactionButton({ tabindex: -1, "aria-hidden": true })}
    {/if}
  </div>
{/if}

{#snippet reactionContent()}
  <Tooltip.Content customAnchor={reactionTooltipTrigger ?? undefined}>
    <p>{m.common_actions_add_a_reaction()}</p>
  </Tooltip.Content>
{/snippet}
