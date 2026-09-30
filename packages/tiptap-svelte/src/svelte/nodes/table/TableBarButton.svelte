<script lang="ts">
  import type { Component } from "svelte";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";
  import {
    TABLE_BAR_CONTROL_CLASS,
    TABLE_BAR_DESTRUCTIVE_CLASS,
    TABLE_BAR_TOOLTIP_PLACEMENT,
  } from "./visual.ts";

  interface Props {
    label: string;
    icon: Component;
    pressed?: boolean;
    disabled?: boolean;
    destructive?: boolean;
    onclick: () => void;
  }

  const {
    label,
    icon: Icon,
    pressed,
    disabled = false,
    destructive = false,
    onclick,
  }: Props = $props();

  const keepEditorSelection = (event: MouseEvent) => event.preventDefault();

  const activate = () => {
    if (disabled) return;

    onclick();
  };
</script>

<Tooltip.Root delayDuration={500}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...mergeProps(props, { onmousedown: keepEditorSelection, onclick: activate })}
        type="button"
        data-table-bar-control
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={disabled || undefined}
        class={cn(TABLE_BAR_CONTROL_CLASS, destructive && TABLE_BAR_DESTRUCTIVE_CLASS)}
      >
        <Icon aria-hidden="true" />
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content {...TABLE_BAR_TOOLTIP_PLACEMENT}>{label}</Tooltip.Content>
</Tooltip.Root>
