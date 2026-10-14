<script lang="ts">
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import MessageBoardPostReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface ReactionTarget {
    readonly id: string;
    readonly teamId: string;
  }

  interface Props {
    post: ReactionTarget;
    compact?: boolean;
    onSubmitReaction?: (emoji: string) => void;
  }

  const { post, compact = false, onSubmitReaction }: Props = $props();

  const z = useZero();

  let open = $state(false);

  const handleSubmitReaction = (emoji: string) => {
    open = false;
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

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: tooltipProps })}
      <MessageBoardPostReactionPicker
        bind:open
        teamId={post.teamId}
        onReactionSelect={handleSubmitReaction}
      >
        <Popover.Trigger>
          {#snippet child({ props: popoverProps })}
            <Button
              {...mergeProps(tooltipProps, popoverProps, {
                onclick: createNonPropagatingHandler(() => undefined),
              })}
              variant="ghost"
              aria-label={m.common_actions_add_reaction()}
              class={cn(
                "aspect-square rounded-full p-0 transition-colors hover:text-primary",
                compact ? "size-7" : "size-10 md:size-auto md:p-2",
                open ? "text-primary" : "text-muted-foreground",
              )}
            >
              <SmilePlus class={compact ? "!size-4" : "!size-5 md:!size-4"} />
            </Button>
          {/snippet}
        </Popover.Trigger>
      </MessageBoardPostReactionPicker>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    <p>{m.common_actions_add_a_reaction()}</p>
  </Tooltip.Content>
</Tooltip.Root>
