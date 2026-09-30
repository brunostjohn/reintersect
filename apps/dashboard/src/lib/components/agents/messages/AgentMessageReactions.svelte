<script lang="ts">
  import type { MessageReaction } from "$lib/components/agents/model";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Popover, Tooltip, useIsPhone } from "@reintersect/ui";
  import { mergeProps } from "@reintersect/ui/utils";
  import ReactionChip from "$lib/components/reactions/ReactionChip.svelte";
  import ReactionGroupScope from "$lib/components/reactions/ReactionGroupScope.svelte";
  import {
    groupReactionActors,
    memberReactionActor,
  } from "$lib/components/reactions/reactionActors";
  import MessageBoardPostReactionPicker from "$lib/components/teams/MessageBoardPostReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { addAgentMessageReaction, removeAgentMessageReaction } from "./messageReactions";

  interface Props {
    reactions?: readonly MessageReaction[];
    messageId: string;
    conversationId: string;
    enabled: boolean;
    live?: boolean;
    class?: string;
  }

  const {
    reactions,
    messageId,
    conversationId,
    enabled,
    live = true,
    class: className,
  }: Props = $props();

  const z = useZero();
  const isPhone = useIsPhone();

  const reactMutate = (emoji: string) =>
    addAgentMessageReaction({ z, conversationId, messageId, emoji, source: "reaction_chip" });

  const unreactMutate = (emoji: string) =>
    removeAgentMessageReaction({ z, conversationId, messageId, emoji });

  const handleReactionSelect = (emoji: string) =>
    addAgentMessageReaction({ z, conversationId, messageId, emoji, source: "reaction_picker" });

  const reactionGroups = $derived(groupReactionActors(reactions ?? [], memberReactionActor));
  const showPicker = $derived(enabled && (reactionGroups.length > 0 || isPhone.current));
  const showReactions = $derived(reactionGroups.length > 0 || showPicker);
</script>

{#snippet pickerButton(buttonProps: Record<string, unknown>)}
  <Button
    {...buttonProps}
    variant="ghost"
    size="sm"
    class="mr-0.5 h-7 w-7 rounded-full p-1 text-muted-foreground hover:text-primary"
    aria-label={m.common_actions_add_reaction()}
  >
    <SmilePlus class="!size-4" />
  </Button>
{/snippet}

{#if showReactions}
  <div class={cn("flex min-h-7 flex-wrap items-center gap-0", className)}>
    <ReactionGroupScope groups={reactionGroups}>
      {#each reactionGroups as { emoji, actors } (emoji)}
        <ReactionChip
          {emoji}
          {actors}
          {live}
          onReact={enabled ? reactMutate : undefined}
          onUnreact={unreactMutate}
        />
      {/each}
    </ReactionGroupScope>

    {#if showPicker}
      {#if live}
        <Tooltip.Root delayDuration={700}>
          <MessageBoardPostReactionPicker onReactionSelect={handleReactionSelect}>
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
          </MessageBoardPostReactionPicker>
        </Tooltip.Root>
      {:else}
        {@render pickerButton({})}
      {/if}
    {/if}
  </div>
{/if}
