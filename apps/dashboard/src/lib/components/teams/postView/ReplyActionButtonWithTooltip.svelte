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
      ? "size-11 p-0 text-muted-foreground hover:text-primary lg:size-6 [@container_reply_(max-width:479px)]:size-7 [@container_reply_(max-width:479px)]:rounded-full"
      : "size-8 p-1 text-muted-foreground hover:text-primary md:size-6 [@container_reply_(max-width:479px)]:size-7 [@container_reply_(max-width:479px)]:rounded-full"}
    aria-label={tooltip}
  >
    <Icon class="!h-4 !w-4" />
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
