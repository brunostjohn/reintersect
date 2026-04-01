<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators, type queries } from "@reintersect/backend/zero";
  import { Button, cn, Popover, Tooltip } from "@reintersect/ui";
  import { mergeProps } from "@reintersect/ui/utils";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import ReplyReaction from "$lib/components/teams/postView/ReplyReaction.svelte";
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
    z.mutate(mutators.commentReaction.create({ emoji, commentId: reply.id, id: createId() }));
  };

  const unreactMutate = (emoji: string) => {
    z.mutate(mutators.commentReaction.delete({ emoji, commentId: reply.id }));
  };

  const groupedReactions = $derived(
    reply.reactions.reduce(
      (acc, reaction) => {
        if (!acc[reaction.emoji]) {
          acc[reaction.emoji] = [];
        }
        acc[reaction.emoji].push(reaction);
        return acc;
      },
      {} as Record<
        string,
        NonNullable<QueryResultType<typeof queries.replies.replies>>[number]["reactions"][number][]
      >,
    ),
  );

  const reactionsList = $derived(Object.entries(groupedReactions));

  const handleEmojiClick = (emoji: Emoji) => {
    z.mutate(
      mutators.commentReaction.create({
        emoji: emoji.skins[0].native,
        commentId: reply.id,
        id: createId(),
      }),
    );
  };

  let reactionListRef = $state<HTMLDivElement | null>(null);
  let reactionPickerTrigger = $state<HTMLButtonElement | null>(null);

  //   let lastReactionsListLength = 0;

  const animationComplete = $state(false);
  const runningTheFirstTime = $state(true);

  // watch([() => reactionListRef, () => reactionsList.length, () => reactionsList], () => {
  //   // if (runningTheFirstTime) {
  //   //   runningTheFirstTime = false;
  //   //   return;
  //   // }
  //   if (!reactionListRef) return;
  //   // if (lastReactionsListLength === reactionsList.length) return;
  //   // lastReactionsListLength = reactionsList.length;

  //   animationComplete = false;

  //   animate(
  //     reactionListRef!,
  //     reactionsList.length === 0
  //       ? { height: 0, maskImage: "linear-gradient(to bottom, black 50%, transparent 100%)" }
  //       : { height: "auto", maskImage: "linear-gradient(to bottom, black 100%, transparent 100%)" },
  //     { duration: 0.1 }
  //   ).then(() => {
  //     animationComplete = true;
  //   });
  // });
</script>

{#if reactionsList.length > 0}
  <!-- {#if showReactions} -->
  <div class={cn("flex items-start gap-2 px-4", className)} bind:this={reactionListRef}>
    {#each reactionsList as [ emoji, reactions ] (emoji)}
      <ReplyReaction {reactions} {emoji} onReact={reactMutate} onUnreact={unreactMutate} />
    {/each}

    <!-- {#if reactionsList.length > 0} -->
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
                  class="h-6 w-6 rounded-full p-1 text-muted-foreground hover:text-primary {reactionsList.length ===
                  0
                    ? 'hidden'
                    : ''}"
                >
                  <SmilePlus class="!h-4 !w-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content> <p>Add a reaction</p> </Tooltip.Content>
          {/snippet}
        </Popover.Trigger>
      </ReactionPicker>
    </Tooltip.Root>
    {#if !runningTheFirstTime}
      <div
        class="bg-trasnsparent pointer-events-none h-6 min-h-6 w-6 min-w-6"
        aria-hidden="true"
      ></div>
    {/if}
    <!-- {/if} -->
  </div>
<!-- {/if} -->
{/if}
