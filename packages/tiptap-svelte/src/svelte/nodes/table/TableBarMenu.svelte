<script module lang="ts">
  import type { Component } from "svelte";

  export interface TableBarMenuAction {
    readonly label: string;
    readonly icon: Component;
    readonly disabledReason: string | null;
    readonly destructive?: boolean;
    readonly run: () => void;
  }
</script>

<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import {
    TABLE_BAR_CONTROL_CLASS,
    TABLE_BAR_MENU_DESTRUCTIVE_ITEM_CLASS,
    TABLE_BAR_MENU_ITEM_CLASS,
    TABLE_BAR_MENU_TOOLTIP_PLACEMENT,
    TABLE_BAR_TOOLTIP_PLACEMENT,
  } from "./visual.ts";

  interface Props {
    label: string;
    icon: Component;
    inserts: ReadonlyArray<TableBarMenuAction>;
    remove: TableBarMenuAction;
  }

  const { label, icon: Icon, inserts, remove }: Props = $props();

  const menuId = $props.id();
  const contentId = `${menuId}-content`;

  let open = $state(false);
  let tooltipOpen = $state(false);
  let tooltipHeld = $state(false);

  const holdTooltip = (menuOpen: boolean) => {
    tooltipOpen = false;
    tooltipHeld = !menuOpen;
  };

  const setTooltipOpen = (next: boolean) => {
    tooltipOpen = next && !open && !tooltipHeld;
  };

  const releaseTooltip = () => {
    tooltipHeld = false;
  };

  $effect(() => {
    if (!tooltipHeld) return;

    const releaseOutsideTrigger = ({ clientX, clientY }: PointerEvent) => {
      const rect = document.getElementById(menuId)?.getBoundingClientRect();
      const overTrigger =
        rect !== undefined &&
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;

      if (!overTrigger) releaseTooltip();
    };

    document.addEventListener("pointermove", releaseOutsideTrigger, true);
    return () => document.removeEventListener("pointermove", releaseOutsideTrigger, true);
  });
</script>

{#snippet actionItem(action: TableBarMenuAction, itemProps: Record<string, unknown>)}
  <Dropdown.Item
    {...itemProps}
    disabled={action.disabledReason !== null}
    onSelect={action.run}
    class={cn(TABLE_BAR_MENU_ITEM_CLASS, action.destructive && TABLE_BAR_MENU_DESTRUCTIVE_ITEM_CLASS)}
  >
    <action.icon aria-hidden="true" />
    {action.label}
  </Dropdown.Item>
{/snippet}

{#snippet menuAction(action: TableBarMenuAction, id: string)}
  {#if action.disabledReason === null}
    {@render actionItem(action, { id })}
  {:else}
    <Tooltip.Root delayDuration={200}>
      <Tooltip.Trigger {id}>
        {#snippet child({ props: tooltipProps })}
          {@render actionItem(action, tooltipProps)}
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content {...TABLE_BAR_MENU_TOOLTIP_PLACEMENT} class="max-w-56 text-xs">
        {action.disabledReason}
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
{/snippet}

<Dropdown.Root bind:open onOpenChange={holdTooltip}>
  <Dropdown.Trigger id={menuId}>
    {#snippet child({ props })}
      <Tooltip.Root
        bind:open={() => tooltipOpen, setTooltipOpen}
        delayDuration={500}
        ignoreNonKeyboardFocus
      >
        <Tooltip.Trigger id={menuId}>
          {#snippet child({ props: tooltipProps })}
            <button
              {...mergeProps(props, tooltipProps)}
              type="button"
              data-table-bar-control
              aria-label={label}
              class={TABLE_BAR_CONTROL_CLASS}
            >
              <Icon aria-hidden="true" />
              <ChevronDown aria-hidden="true" class="!size-3 text-muted-foreground" />
            </button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content {...TABLE_BAR_TOOLTIP_PLACEMENT}>{label}</Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content id={contentId} align="start" class="min-w-44" portalProps={{ disabled: true }}>
    {#each inserts as action, index (action.label)}
      {@render menuAction(action, `${menuId}-insert-${index}`)}
    {/each}
    <Dropdown.Separator />
    {@render menuAction(remove, `${menuId}-remove`)}
  </Dropdown.Content>
</Dropdown.Root>
