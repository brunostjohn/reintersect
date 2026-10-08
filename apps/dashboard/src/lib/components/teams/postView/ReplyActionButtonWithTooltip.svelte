<script lang="ts">
  import type { Component } from "svelte";
  import { Button, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    icon: Component<{ class?: string }>;
    tooltip: string;
    onClick?: () => void;
    buttonProps?: Record<string, unknown>;
    live?: boolean;
    mobile?: boolean;
  }

  const {
    icon: Icon,
    tooltip,
    onClick,
    buttonProps = {},
    live = true,
    mobile = false,
  }: Props = $props();

  const triggerId = $derived(typeof buttonProps.id === "string" ? buttonProps.id : undefined);
</script>

{#snippet actionButton(props: Record<string, unknown>)}
  <Button
    {...props}
    variant="ghost"
    size="sm"
    class={mobile
      ? "group/reply-action size-11 rounded-full p-0 text-muted-foreground hover:bg-transparent hover:text-primary lg:size-6 [@container_reply_(max-width:479px)]:size-7"
      : "group/reply-action size-8 rounded-full p-0 text-muted-foreground hover:bg-transparent hover:text-primary md:size-6 [@container_reply_(max-width:479px)]:size-7"}
    aria-label={tooltip}
  >
    <span
      class="pointer-events-none flex size-full max-h-7 max-w-7 items-center justify-center rounded-full transition-colors group-hover/reply-action:bg-accent"
    >
      <Icon class="!h-4 !w-4" />
    </span>
  </Button>
{/snippet}

{#if live}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger id={triggerId}>
      {#snippet child({ props: tooltipProps })}
        {@render actionButton(mergeProps(tooltipProps, buttonProps, { onclick: onClick }))}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content> {tooltip} </Tooltip.Content>
  </Tooltip.Root>
{:else}
  {@render actionButton({ tabindex: -1, "aria-hidden": true })}
{/if}
