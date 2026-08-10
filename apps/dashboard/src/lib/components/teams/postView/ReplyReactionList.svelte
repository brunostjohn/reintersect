<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { Button, cn, IsPhone, Popover, Tooltip } from "@reintersect/ui";
  import { mergeProps } from "@reintersect/ui/utils";
  import { mutators, type queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import { groupReactionActors, teamReactionActor } from "$lib/components/reactions/reactionActors";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";

  interface Props {
    reply:
      | NonNullable<QueryResultType<typeof queries.replies.replies>>[number]
      | NonNullable<QueryResultType<typeof queries.replies.replies>>[number]["replies"][number];
    class?: string;
  }

  const { reply, class: className }: Props = $props();

  const z = useZero();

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
  const isPhone = new IsPhone();
  const showReactions = $derived(reactionGroups.length > 0 || isPhone.current);

  const handleEmojiClick = (emoji: Emoji) => {
    const selectedEmoji = emoji.skins[0].native;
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

{#if showReactions}
  <div class={cn("flex items-center gap-0 px-4", className)}>
    {#each reactionGroups as { emoji, actors } (emoji)}
      <ReactionChip {emoji} {actors} onReact={reactMutate} onUnreact={unreactMutate} />
    {/each}

    <Tooltip.Root delayDuration={700}>
      <ReactionPicker onEmojiClick={handleEmojiClick}>
        <Popover.Trigger>
          {#snippet child({ props: popoverProps })}
            <Tooltip.Trigger>
              {#snippet child({ props: tooltipProps })}
                <Button
                  {...mergeProps(tooltipProps, popoverProps)}
                  variant="ghost"
                  size="sm"
                  bind:ref={reactionPickerTrigger}
                  class="h-7 w-7 rounded-full p-1 text-muted-foreground hover:text-primary"
                >
                  <SmilePlus class="!size-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content> <p>Add a reaction</p> </Tooltip.Content>
          {/snippet}
        </Popover.Trigger>
      </ReactionPicker>
    </Tooltip.Root>
  </div>
{/if}
