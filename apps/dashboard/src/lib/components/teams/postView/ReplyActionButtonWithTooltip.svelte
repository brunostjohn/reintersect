<script lang="ts">
  import type { Component } from "svelte";
  import { Button, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    icon: Component<{ class?: string }>;
    tooltip: string;
    onClick?: () => void;
    buttonProps?: Record<string, unknown>;
  }

  const { icon: Icon, tooltip, onClick, buttonProps = {} }: Props = $props();
  const triggerId = $derived(typeof buttonProps.id === "string" ? buttonProps.id : undefined);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger id={triggerId}>
    {#snippet child({ props: tooltipProps })}
      <Button
        {...mergeProps(tooltipProps, buttonProps, { onclick: onClick })}
        variant="ghost"
        size="sm"
        class="size-8 p-1 text-muted-foreground hover:text-primary md:size-6"
      >
        <Icon class="!h-4 !w-4" />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content> {tooltip} </Tooltip.Content>
</Tooltip.Root>
