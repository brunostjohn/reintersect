<script lang="ts">
  import type { DisplayedStatus } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import {
    describeCustomStatus,
    STATUS_TOOLTIP_DELAY_MS,
    toStatusView,
  } from "$lib/presence/memberStatus";

  interface Props {
    status: DisplayedStatus;
    showText?: boolean;
    tooltip?: boolean;
    emojiSizePx?: number;
    class?: string;
    textClass?: string;
  }

  const {
    status,
    showText = false,
    tooltip = true,
    emojiSizePx = 14,
    class: className,
    textClass,
  }: Props = $props();

  const view = $derived(toStatusView(status));
  const description = $derived(describeCustomStatus(view));
  const rootClass = $derived(cn("flex items-center gap-1", className));
</script>

{#snippet content()}
  <span aria-hidden="true" class="flex shrink-0 items-center">
    <TextReactionGlyph emoji={view.emoji} sizePx={emojiSizePx} />
  </span>
  {#if showText && view.text}
    <span aria-hidden="true" class={cn("min-w-0 truncate", textClass)}>{view.text}</span>
  {/if}
  <span class="sr-only">{m.member_status_sr_label({ status: description ?? view.emoji })}</span>
{/snippet}

{#if tooltip && description}
  <Tooltip.Root delayDuration={STATUS_TOOLTIP_DELAY_MS}>
    <Tooltip.Trigger tabindex={-1}>
      {#snippet child({ props })}
        <span {...props} data-custom-status="" class={rootClass}>{@render content()}</span>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content side="top" class="max-w-72 px-2.5 py-1 text-[13px] leading-snug">
      {description}
    </Tooltip.Content>
  </Tooltip.Root>
{:else}
  <span data-custom-status="" class={rootClass}>{@render content()}</span>
{/if}
