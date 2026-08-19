<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import Gavel from "@lucide/svelte/icons/gavel";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import MessageBoardPostReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useDecisionState } from "$lib/components/teams/postView/useDecisionState.svelte";
  import { useZero } from "$lib/components/zero";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
    onSubmitReaction?: (e: Emoji) => void;
  }

  const { post, teamSlug, onSubmitReaction }: Props = $props();

  const viewingInfinite = false;
  const hideReply = true;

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
  const decisionState = useDecisionState(() => post);

  let resolveDialogOpen = $state(false);
  const handleDecide = () => {
    resolveDialogOpen = true;
  };

  const handleSubmitReaction = (e: Emoji) => {
    const emoji = e.skins[0].native;
    reactionPickerOpen = false;
    analytics.capture("post_reaction_selected", {
      action: "add",
      circle_id: post.teamId,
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
    onSubmitReaction?.(e);
  };
</script>

{#snippet replyContent()}
  <Tooltip.Content
    customAnchor={viewingInfinite ? replyTooltipTrigger : undefined}
    class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150"
  >
    <p>Add a reply</p>
  </Tooltip.Content>
{/snippet}

<div class="mr-1 flex items-center">
  <Tooltip.Root delayDuration={700}>
    {#if !hideReply}
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...mergeProps(props, {
              onclick: createNonPropagatingHandler(handlePressAddReply),
            })}
            variant="ghost"
            bind:ref={replyTooltipTrigger}
            class="aspect-square size-10 rounded-full p-0 text-muted-foreground transition-colors hover:text-primary md:size-auto md:p-2"
          >
            <MessageCircle class="!size-5 md:!size-4" />
          </Button>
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
          onEmojiClick={handleSubmitReaction}
        >
          <Popover.Trigger>
            {#snippet child({ props: popoverProps })}
              <Button
                {...mergeProps(tooltipProps, popoverProps, {
                  onclick: createNonPropagatingHandler(handlePressAddReaction),
                })}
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
  {#if !decisionState.decided}
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...mergeProps(props, {
              onclick: createNonPropagatingHandler(handleDecide),
            })}
            variant="ghost"
            disabled={decisionState.pending}
            class="aspect-square size-10 rounded-full p-0 text-muted-foreground transition-colors hover:text-primary md:size-auto md:p-2"
            aria-label="Resolve this conversation"
          >
            <Gavel class="!size-5 md:!size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
        <p>{decisionState.pending ? "Working on it…" : "Resolve this conversation"}</p>
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
</div>

{#snippet reactionContent()}
  <Tooltip.Content
    customAnchor={viewingInfinite ? reactionTooltipTrigger : undefined}
    class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150"
  >
    <p>Add a reaction</p>
  </Tooltip.Content>
{/snippet}
