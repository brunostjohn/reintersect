<script lang="ts">
  import type { ChatPromise } from "./promises";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import PromiseMachineChip from "./PromiseMachineChip.svelte";
  import { PROMISE_CHIP_CLASS, PROMISE_GLYPHS } from "./promiseChipParts";
  import { closedChangeOf, movedChangeOf } from "./promiseMachine";
  import { isPromiseOverdue, promiseLabel, promiseMachineLabel } from "./promises";

  interface Props {
    promise: ChatPromise;
    now: number;
    live?: boolean;
    onDone?: () => void;
    onDrop?: () => void;
    onReopen?: () => void;
    onjump?: (messageId: string) => void;
  }

  const { promise, now, live = true, onDone, onDrop, onReopen, onjump }: Props = $props();

  const label = $derived(promiseLabel(promise, now));
  const overdue = $derived(isPromiseOverdue(promise, now));
  const actionable = $derived(promise.own && promise.state === "open" && onDone !== undefined);
  const closedByReintersect = $derived(closedChangeOf(promise.machine));
  const moved = $derived(movedChangeOf(promise.machine));
  const movedNote = $derived(
    moved === null ? null : promiseMachineLabel({ change: moved, dueAt: promise.dueAt, now }),
  );
  const Glyph = $derived(PROMISE_GLYPHS[promise.state]);
  const probableMark = $derived(promise.probable ? "" : undefined);

  const chipClass = $derived(
    cn(PROMISE_CHIP_CLASS, overdue ? "text-foreground/80" : "text-muted-foreground"),
  );
</script>

{#snippet content()}
  <Glyph class={cn("size-3 shrink-0", overdue && PHASE_TONES.waiting)} aria-hidden="true" />
  <span class="sr-only">{m.dm_extras_promise_menu_label()}:</span>
  <span class="min-w-0 truncate">{label}</span>
{/snippet}

{#snippet menuButton(buttonProps: Record<string, unknown>)}
  <button
    {...buttonProps}
    type="button"
    class={cn(
      chipClass,
      "relative pr-1.5 transition-colors before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    )}
    data-chat-promise={promise.id}
    data-promise-state={overdue ? "overdue" : promise.state}
    data-promise-moved={moved === null ? undefined : ""}
    data-promise-probable={probableMark}
  >
    {@render content()}
    <ChevronDown class="size-3 shrink-0 opacity-60" aria-hidden="true" />
  </button>
{/snippet}

{#snippet about()}
  <span class="block">{promise.text}</span>
  {#if movedNote}
    <span class="mt-1 block text-white/70" data-promise-moved-note="">{movedNote}</span>
  {/if}
{/snippet}

{#if closedByReintersect}
  <PromiseMachineChip {promise} change={closedByReintersect} {now} {live} {onReopen} {onjump} />
{:else if actionable}
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area class="inline-flex min-w-0">
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          {#if movedNote && live}
            <Tooltip.Root delayDuration={700}>
              <Tooltip.Trigger id={props.id}>
                {#snippet child({ props: tooltipProps })}
                  {@render menuButton(mergeProps(tooltipProps, props))}
                {/snippet}
              </Tooltip.Trigger>
              <Tooltip.Content class="max-w-64 text-pretty">{movedNote}</Tooltip.Content>
            </Tooltip.Root>
          {:else}
            {@render menuButton(props)}
          {/if}
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.dm_extras_promise_menu_label()}
      dropdownAlign="start"
      dropdownSideOffset={6}
      dropdownClass="w-64"
    >
      <DropdownContextMenu.Group>
        <DropdownContextMenu.GroupHeading class="whitespace-normal text-pretty">
          <span class="line-clamp-3">{promise.text}</span>
          {#if movedNote}
            <span
              class="mt-1 block text-xs font-normal leading-4 text-muted-foreground"
              data-promise-moved-note=""
            >
              {movedNote}
            </span>
          {/if}
        </DropdownContextMenu.GroupHeading>
        <DropdownContextMenu.Item closeOnSelect onSelect={onDone}>
          <Check class="mr-2 size-4" />
          {m.dm_extras_promise_action_done()}
        </DropdownContextMenu.Item>
        <DropdownContextMenu.Item closeOnSelect onSelect={onDrop}>
          <X class="mr-2 size-4" />
          {m.dm_extras_promise_action_drop()}
        </DropdownContextMenu.Item>
      </DropdownContextMenu.Group>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
{:else if live && promise.state === "open"}
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <span
          {...props}
          class={chipClass}
          data-chat-promise={promise.id}
          data-promise-state={overdue ? "overdue" : promise.state}
          data-promise-moved={moved === null ? undefined : ""}
          data-promise-probable={probableMark}
        >
          {@render content()}
        </span>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content class="max-w-64 text-pretty">{@render about()}</Tooltip.Content>
  </Tooltip.Root>
{:else}
  <span
    class={chipClass}
    data-chat-promise={promise.id}
    data-promise-state={overdue ? "overdue" : promise.state}
    data-promise-probable={probableMark}
  >
    {@render content()}
  </span>
{/if}
