<script lang="ts">
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Popover, Tooltip, useIsPhone } from "@reintersect/ui";
  import { mergeProps } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import { groupReactionActors, teamReactionActor } from "$lib/components/reactions/reactionActors";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";

  interface Props {
    reply: ConversationEventReply;
    teamId?: string | null;
    class?: string;
    live?: boolean;
  }

  const { reply, teamId, class: className, live = true }: Props = $props();

  const z = useZero();
  const circleWritable = useCircleWritable();

  const reactMutate = (emoji: string) => {
    analytics.capture("comment_reaction_selected", {
      action: "add",
      comment_id: reply.id,
      emoji,
      post_id: reply.postId,
      source: "reaction_chip",
    });
    z.mutate(
      mutators.commentReaction.create({
        emoji,
        commentId: reply.id,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };

  const unreactMutate = (emoji: string) => {
    analytics.capture("comment_reaction_selected", {
      action: "remove",
      comment_id: reply.id,
      emoji,
      post_id: reply.postId,
      source: "reaction_chip",
    });
    z.mutate(mutators.commentReaction.delete({ emoji, commentId: reply.id }));
  };

  const reactionGroups = $derived(groupReactionActors(reply.reactions, teamReactionActor));
  const isPhone = useIsPhone();
  const showReactions = $derived(
    reactionGroups.length > 0 || (isPhone.current && circleWritable.current),
  );

  const handleReactionSelect = (selectedEmoji: string) => {
    analytics.capture("comment_reaction_selected", {
      action: "add",
      comment_id: reply.id,
      emoji: selectedEmoji,
      post_id: reply.postId,
      source: "reaction_picker",
    });
    z.mutate(
      mutators.commentReaction.create({
        emoji: selectedEmoji,
        commentId: reply.id,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };

  let reactionPickerTrigger = $state<HTMLButtonElement | null>(null);
</script>

{#snippet pickerButton(buttonProps: Record<string, unknown>)}
  <Button
    {...buttonProps}
    variant="ghost"
    size="sm"
    bind:ref={reactionPickerTrigger}
    class="h-7 w-7 rounded-full p-1 text-muted-foreground hover:text-primary max-lg:first:-ml-1.5"
  >
    <SmilePlus class="!size-4" />
  </Button>
{/snippet}

{#if showReactions}
  <div
    class={cn("flex min-h-7 items-center gap-0 px-4 [@container_reply_(max-width:479px)]:flex-wrap [@container_reply_(max-width:479px)]:gap-y-1", className)}
  >
    <ReactionGroupScope groups={reactionGroups}>
      {#each reactionGroups as { emoji, actors } (emoji)}
        <ReactionChip
          {emoji}
          {actors}
          {live}
          onReact={circleWritable.current ? reactMutate : undefined}
          onUnreact={circleWritable.current ? unreactMutate : undefined}
        />
      {/each}
    </ReactionGroupScope>

    {#if circleWritable.current}
      {#if live}
        <Tooltip.Root delayDuration={700}>
          <ReactionPicker {teamId} onReactionSelect={handleReactionSelect}>
            <Popover.Trigger>
              {#snippet child({ props: popoverProps })}
                <Tooltip.Trigger>
                  {#snippet child({ props: tooltipProps })}
                    {@render pickerButton(mergeProps(tooltipProps, popoverProps))}
                  {/snippet}
                </Tooltip.Trigger>
                <Tooltip.Content> <p>{m.common_actions_add_a_reaction()}</p> </Tooltip.Content>
              {/snippet}
            </Popover.Trigger>
          </ReactionPicker>
        </Tooltip.Root>
      {:else}
        {@render pickerButton({})}
      {/if}
    {/if}
  </div>
{/if}
