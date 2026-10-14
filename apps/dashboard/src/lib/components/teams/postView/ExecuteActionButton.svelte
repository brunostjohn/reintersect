<script lang="ts">
  import type { ExecuteIntentState } from "./executeIntent.svelte";
  import Bot from "@lucide/svelte/icons/bot";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { createNonPropagatingHandler, testIdProps } from "$lib/utils";
  import {
    ACTION_ROW_BUTTON_CLASS,
    ACTION_ROW_ICON_CLASS,
    COMPACT_ACTION_BUTTON_CLASS,
    COMPACT_ACTION_ICON_CLASS,
  } from "./actionRowButton";
  import HoldToSkipHint from "./HoldToSkipHint.svelte";

  interface Props {
    intent: ExecuteIntentState;
    variant?: "default" | "floating" | "compact";
    label?: string;
  }

  const { intent, variant = "default", label }: Props = $props();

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

  const handleClick = createNonPropagatingHandler((event: MouseEvent) => {
    void intent.request({ skipDialog: event.altKey });
  });
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...mergeProps(props, { onclick: handleClick })}
        variant="ghost"
        aria-label={intent.label}
        aria-disabled={intent.blockedReason ? "true" : undefined}
        disabled={intent.pending}
        class={cn(buttonClass, { "cursor-not-allowed": intent.blockedReason !== undefined })}
        {...testIdProps("executeConversation")}
      >
        <Bot class={iconClass} />
        {label}
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-xs whitespace-normal break-words">
    {#if intent.blockedReason}
      <p>{intent.blockedReason}</p>
    {:else}
      <p>{intent.label}</p>
      <HoldToSkipHint />
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
