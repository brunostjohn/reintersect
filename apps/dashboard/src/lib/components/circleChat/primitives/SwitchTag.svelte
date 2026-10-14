<script module lang="ts">
  export type SwitchTagVariant = "chip" | "inline";

  const TOOLTIP_DELAY_MS = 700;

  interface VariantStyle {
    readonly shape: string;
    readonly pressed: string;
    readonly rest: string;
  }

  const VARIANTS: Record<SwitchTagVariant, VariantStyle> = {
    chip: {
      shape: "h-5 max-w-64 rounded-full px-2 text-[11px]",
      pressed: "bg-muted text-foreground",
      rest: "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
    },
    inline: {
      shape: "h-5 max-w-72 rounded-sm text-xs",
      pressed: "text-foreground",
      rest: "text-muted-foreground hover:text-foreground",
    },
  };
</script>

<script lang="ts">
  import type { ConversationLabel } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    label: Pick<ConversationLabel, "conversationId" | "title">;
    detail?: string;
    variant?: SwitchTagVariant;
    pressed?: boolean;
    tabindex?: number;
    accessibleName?: string;
    tooltip?: string;
    class?: string;
    onselect?: () => void;
    onpreview?: (active: boolean) => void;
  }

  const {
    label,
    detail,
    variant = "chip",
    pressed = false,
    tabindex,
    accessibleName,
    tooltip,
    class: className,
    onselect,
    onpreview,
  }: Props = $props();

  const style = $derived(VARIANTS[variant]);
</script>

{#snippet tag(triggerProps: Record<string, unknown>)}
  <button
    {...mergeProps(triggerProps, {
      onclick: onselect,
      onpointerenter: () => onpreview?.(true),
      onpointerleave: () => onpreview?.(false),
      onfocus: () => onpreview?.(true),
      onblur: () => onpreview?.(false),
    })}
    type="button"
    class={cn(
      "relative inline-flex min-w-0 shrink items-center gap-1 font-medium leading-none transition-colors before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      style.shape,
      pressed ? style.pressed : style.rest,
      className,
    )}
    aria-pressed={pressed}
    aria-label={accessibleName ?? m.circle_chat_switch_tag_focus({ title: label.title })}
    {tabindex}
    data-switch-tag={label.conversationId}
    data-variant={variant}
  >
    <span class="min-w-0 truncate">{label.title}</span>
    {#if detail}
      <span class="shrink-0 tabular-nums" aria-hidden="true">{detail}</span>
    {/if}
  </button>
{/snippet}

{#if tooltip}
  <Tooltip.Root delayDuration={TOOLTIP_DELAY_MS}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        {@render tag(props)}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{tooltip}</Tooltip.Content>
  </Tooltip.Root>
{:else}
  {@render tag({})}
{/if}
