<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Gavel from "@lucide/svelte/icons/gavel";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Popover, Tooltip } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import CallActionButton from "$lib/components/calls/CallActionButton.svelte";
  import { useCallIntent } from "$lib/components/calls/callIntent.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import ExecuteActionButton from "$lib/components/teams/postView/ExecuteActionButton.svelte";
  import { useExecuteIntent } from "$lib/components/teams/postView/executeIntent.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import MessageBoardPostReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import { useZero } from "$lib/components/zero";
  import { createNonPropagatingHandler } from "$lib/utils";
  import HoldToSkipHint from "./HoldToSkipHint.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    onSubmitReaction?: (emoji: string) => void;
    onExecute: () => void;
    onResolve: () => void;
    variant?: "default" | "floating";
  }

  const { post, onSubmitReaction, onExecute, onResolve, variant = "default" }: Props = $props();

  let reactionPickerOpen = $state(false);
  const handlePressAddReaction = () => {
    //
  };

  const z = useZero();
  const circleWritable = useCircleWritable();
  const decisions = usePostDecisionState();
  const decisionLabel = $derived(
    decisions.decided
      ? m.circles_post_actions_update_decision()
      : m.circles_post_actions_resolve_this(),
  );
  const executeIntent = useExecuteIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    source: "actions_bar",
    onOpenDialog: onExecute,
  }));
  const callIntent = useCallIntent(() => ({
    postId: post.id,
    teamId: post.teamId,
    teamSlug: post.team?.slug ?? "",
    source: variant === "floating" ? "floating_header" : "actions_bar",
  }));

  const inCircle = $derived(!isUnpromotedAppConversation(post));

  const handleDecide = (event: MouseEvent) => {
    if (decisions.loading) return;

    if (event.altKey) {
      void decisions.resolve({ mode: "resolve" }, "alt_click");
      return;
    }

    onResolve();
  };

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

<div class={cn("flex items-center", variant === "default" && "mr-1")}>
  {#if variant === "default" && circleWritable.current}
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
                <Button
                  {...mergeProps(tooltipProps, popoverProps, {
                    onclick: createNonPropagatingHandler(handlePressAddReaction),
                  })}
                  variant="ghost"
                  aria-label={m.common_actions_add_reaction()}
                  class={cn(
                    "aspect-square rounded-full p-0 transition-colors hover:text-primary",
                    "size-10 md:size-auto md:p-2",
                    reactionPickerOpen ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <SmilePlus class="!size-5 md:!size-4" />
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
  {/if}
  {#if inCircle && decisions.enabled}
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...mergeProps(props, {
              onclick: createNonPropagatingHandler(handleDecide),
            })}
            variant="ghost"
            disabled={decisions.loading || decisions.pending}
            class={cn(
              "aspect-square rounded-full p-0 text-muted-foreground transition-colors hover:text-primary",
              variant === "floating" ? "size-11" : "size-10 md:size-auto md:p-2",
            )}
            aria-label={decisionLabel}
          >
            <Gavel class={variant === "floating" ? "!size-5" : "!size-5 md:!size-4"} />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>
        <p>{decisions.pending ? m.circles_decision_working() : decisionLabel}</p>
        {#if !(decisions.loading || decisions.pending)}
          <HoldToSkipHint />
        {/if}
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
  {#if inCircle && executeIntent.enabled}
    <ExecuteActionButton intent={executeIntent} {variant} />
  {/if}
  {#if post.team?.slug && circleWritable.current}
    <CallActionButton intent={callIntent} {variant} />
  {/if}
</div>
