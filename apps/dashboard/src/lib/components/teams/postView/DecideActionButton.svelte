<script lang="ts">
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { createNonPropagatingHandler } from "$lib/utils";
  import {
    ACTION_ROW_BUTTON_CLASS,
    ACTION_ROW_ICON_CLASS,
    COMPACT_ACTION_BUTTON_CLASS,
    COMPACT_ACTION_ICON_CLASS,
  } from "./actionRowButton";
  import HoldToSkipHint from "./HoldToSkipHint.svelte";

  interface Props {
    onResolve: () => void;
    variant?: "default" | "floating" | "compact";
    label?: string;
  }

  const { onResolve, variant = "default", label }: Props = $props();

  const decisions = usePostDecisionState();

  const decisionLabel = $derived(
    decisions.decided
      ? m.circles_post_actions_update_decision()
      : m.circles_post_actions_resolve_this(),
  );
  const buttonClass = $derived.by(() => {
    if (label !== undefined) return ACTION_ROW_BUTTON_CLASS;
    if (variant === "compact") return COMPACT_ACTION_BUTTON_CLASS;

    return cn(
      "aspect-square rounded-full p-0 text-muted-foreground transition-colors hover:text-primary",
      variant === "floating" ? "size-11" : "size-10 md:size-auto md:p-2",
    );
  });
  const iconClass = $derived.by(() => {
    if (label !== undefined) return ACTION_ROW_ICON_CLASS;
    if (variant === "compact") return COMPACT_ACTION_ICON_CLASS;

    return variant === "floating" ? "!size-5" : "!size-5 md:!size-4";
  });

  const handleDecide = (event: MouseEvent) => {
    if (decisions.loading) return;

    if (event.altKey) {
      void decisions.resolve({ mode: "resolve" }, "alt_click");
      return;
    }

    onResolve();
  };
</script>

{#if decisions.enabled}
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...mergeProps(props, {
            onclick: createNonPropagatingHandler(handleDecide),
          })}
          variant="ghost"
          disabled={decisions.loading || decisions.pending}
          class={buttonClass}
          aria-label={decisionLabel}
          data-decide-action=""
        >
          <Gavel class={iconClass} />
          {label}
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
