<script lang="ts">
  import type { Component } from "svelte";
  import type { ProactiveFeedback, ProactiveMessage } from "$lib/components/circleChat/types";
  import ThumbsDown from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { useZeroMutation } from "$lib/components/zero";

  interface FeedbackAction {
    readonly icon: Component<{ class?: string }>;
    readonly label: string;
    readonly feedback: ProactiveFeedback | undefined;
    readonly dismiss: boolean;
  }

  interface Props {
    proactive: ProactiveMessage;
    class?: string;
  }

  const { proactive, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const respond = useZeroMutation(() => ({
    mutator: mutators.circleChat.dismissProactive,
    errorMessage: m.circle_chat_machine_proactive_feedback_failed(),
  }));

  const ACTIONS: ReadonlyArray<FeedbackAction> = [
    {
      icon: ThumbsUp,
      label: m.circle_chat_machine_proactive_useful(),
      feedback: "helpful",
      dismiss: false,
    },
    {
      icon: ThumbsDown,
      label: m.circle_chat_machine_proactive_not_useful(),
      feedback: "unhelpful",
      dismiss: true,
    },
    { icon: X, label: m.common_actions_dismiss(), feedback: undefined, dismiss: true },
  ];

  const useful = $derived(proactive.feedback === "helpful");
  const actions = $derived(
    useful ? Array.filter(ACTIONS, ({ feedback }) => feedback === undefined) : ACTIONS,
  );

  const send = ({ feedback, dismiss }: FeedbackAction) => {
    void respond.mutate({
      teamId: interaction.teamId,
      proactiveId: proactive.id,
      feedback,
      dismiss,
    });
  };
</script>

{#if !proactive.dismissed}
  <fieldset
    class={cn("flex shrink-0 items-center gap-0.5", className)}
    aria-label={m.circle_chat_machine_proactive_feedback_label()}
    data-proactive-feedback={useful ? "helpful" : ""}
  >
    {#if useful}
      <span class="inline-flex size-6 shrink-0 items-center justify-center text-muted-foreground">
        <ThumbsUp class="size-3.5 fill-current" aria-hidden="true" />
        <span class="sr-only">{m.circle_chat_machine_proactive_marked_useful()}</span>
      </span>
    {/if}

    {#each actions as action (action.label)}
      <Tooltip.Root delayDuration={800}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...mergeProps(props, { onclick: () => send(action) })}
              variant="ghost"
              size="icon"
              class="size-6 rounded-full text-muted-foreground/80 hover:bg-muted hover:text-foreground"
              aria-label={action.label}
            >
              <action.icon class="!size-3.5" />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{action.label}</Tooltip.Content>
      </Tooltip.Root>
    {/each}
  </fieldset>
{/if}
