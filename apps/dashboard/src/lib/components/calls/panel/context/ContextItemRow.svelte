<script lang="ts">
  import type {
    CallDoIt,
    CallLiveItem,
    CallReassignTarget,
    DoItStart,
  } from "$lib/components/calls/types";
  import Check from "@lucide/svelte/icons/check";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import UserRoundPen from "@lucide/svelte/icons/user-round-pen";
  import X from "@lucide/svelte/icons/x";
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import DoItButton from "$lib/components/calls/echo/DoItButton.svelte";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import { CONTEXT_GLYPH } from "./contextStyles";
  import {
    canDoItem,
    ITEM_TINT,
    itemDoItEcho,
    itemGlyph,
    itemKindLabel,
    itemLead,
    noteReaches,
  } from "./itemModel";

  interface ItemControl {
    readonly label: string;
    readonly icon: typeof X;
    readonly triggerProps: Record<string, unknown>;
    readonly id?: string;
  }

  interface Props {
    item: CallLiveItem;
    arriving?: boolean;
    viewerMemberId?: string | null;
    reassignTargets?: readonly CallReassignTarget[];
    doIt?: CallDoIt | null;
    doItBlocked?: boolean;
    ondismiss?: (itemId: string) => Promise<void>;
    onreassign?: (itemId: string, identity: string) => Promise<void>;
    ondoit?: (item: CallLiveItem) => Promise<DoItStart>;
  }

  const {
    item,
    arriving = false,
    viewerMemberId = null,
    reassignTargets = [],
    doIt = null,
    doItBlocked = false,
    ondismiss,
    onreassign,
    ondoit,
  }: Props = $props();

  const TEXT = "text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]";
  const CONTROL =
    "relative flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 before:absolute before:-inset-1 hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=open]:bg-muted/60 data-[state=open]:text-foreground";

  const reassignId = $props.id();

  const Glyph = $derived(itemGlyph(item.kind));
  const note = $derived(item.kind === "note");
  const lead = $derived(itemLead(item));
  const kindLabel = $derived(itemKindLabel(item.kind));
  const reaches = $derived(noteReaches(item, Date.now()));
  const quote = $derived(item.quote.length > 0 ? item.quote : null);
  const doable = $derived(canDoItem({ item, viewerMemberId }));
  const reassignable = $derived(item.kind === "action" && reassignTargets.length > 0);
  const dismissLabel = $derived(
    note ? m.calls_panel_context_item_undo() : m.common_actions_dismiss(),
  );

  let busy = $state(false);

  const settle = async (work: Promise<void>) => {
    busy = true;

    try {
      await work;
    } finally {
      busy = false;
    }
  };

  const dismiss = (handler: (itemId: string) => Promise<void>) => {
    void settle(handler(item.id));
  };

  const reassign = (
    handler: (itemId: string, identity: string) => Promise<void>,
    identity: string,
  ) => {
    if (identity === item.ownerIdentity) return;

    void settle(handler(item.id, identity));
  };
</script>

{#snippet control({ label, icon: Icon, triggerProps, id }: ItemControl)}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger {id}>
      {#snippet child({ props })}
        <button
          {...mergeProps(props, triggerProps)}
          type="button"
          class={CONTROL}
          aria-label={label}
          disabled={busy}
        >
          <Icon class="size-3.5" aria-hidden="true" />
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div
  class="group/item relative flex min-w-0 gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150 has-[[data-item-quote]:focus-visible]:ring-2 has-[[data-item-quote]:hover]:bg-muted/50 has-[[data-item-quote]:focus-visible]:ring-ring"
>
  <span class={CONTEXT_GLYPH} aria-hidden="true">
    <span
      class={cn("relative inline-flex size-3.5 items-center justify-center", ITEM_TINT[item.kind])}
    >
      {#if arriving}
        <span class="item-ring absolute inset-0 rounded-full border border-current"></span>
      {/if}
      <span class={cn("inline-flex", arriving && "item-arrive")}><Glyph class="size-3.5" /></span>
    </span>
  </span>

  <div class="flex min-w-0 flex-1 flex-col">
    <ContextQuoteCard
      {quote}
      href={null}
      label={m.calls_panel_context_echo_quote_label()}
      side={doable && ondoit ? "top" : "bottom"}
      onopen={() => undefined}
    >
      {#snippet trigger(triggerProps)}
        <button
          {...mergeProps(triggerProps, {
            class: `${TEXT} cursor-default text-left after:absolute after:inset-0 after:rounded-md focus-visible:outline-none`,
          })}
          type="button"
          data-item-quote
        >
          {#if kindLabel}
            <span class="sr-only">{kindLabel}:</span>{" "}
          {/if}
          {#if note}
            <span class="block font-medium">{lead}</span>{" "}
          {:else}
            <span class="font-medium">{lead}</span>{" "}
            <span class="text-muted-foreground" aria-hidden="true">·</span>{" "}
          {/if}
          {item.text}
        </button>
      {/snippet}
    </ContextQuoteCard>

    <span class="mt-0.5 text-[11px] leading-4 text-muted-foreground [overflow-wrap:anywhere]">
      <span class="tabular-nums">{formatCallTimestamp(item.atMs)}</span>
      {#if reaches}
        <span aria-hidden="true">·</span>
        {reaches}
      {/if}
    </span>

    {#if doable && ondoit}
      <div class="relative mt-1.5 flex min-w-0">
        <DoItButton
          echo={itemDoItEcho(item)}
          {doIt}
          ondoit={() => ondoit(item)}
          blocked={doItBlocked}
          variant="inline"
        />
      </div>
    {/if}
  </div>

  {#if ondismiss || (reassignable && onreassign)}
    <div
      class={cn(
        "relative flex h-[1lh] shrink-0 items-center gap-0.5 transition-opacity duration-150",
        !note &&
          "[@media(hover:hover)]:opacity-0 group-focus-within/item:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:hover)]:group-hover/item:opacity-100",
      )}
    >
      {#if reassignable && onreassign}
        <Dropdown.Root>
          <Dropdown.Trigger id={reassignId}>
            {#snippet child({ props })}
              {@render control({
                label: m.calls_panel_context_item_reassign(),
                icon: UserRoundPen,
                triggerProps: props,
                id: reassignId,
              })}
            {/snippet}
          </Dropdown.Trigger>
          <Dropdown.Content align="end" sideOffset={6} class="max-w-64">
            <Dropdown.Group>
              <Dropdown.GroupHeading
                >{m.calls_panel_context_item_reassign_heading()}</Dropdown.GroupHeading
              >
              {#each reassignTargets as target (target.identity)}
                <Dropdown.Item onSelect={() => reassign(onreassign, target.identity)}>
                  <span class="truncate">{target.name}</span>
                  <Check
                    class={cn(
                      "ml-3 shrink-0",
                      target.identity !== item.ownerIdentity && "text-transparent",
                    )}
                  />
                </Dropdown.Item>
              {/each}
            </Dropdown.Group>
          </Dropdown.Content>
        </Dropdown.Root>
      {/if}

      {#if ondismiss}
        {@render control({
          label: dismissLabel,
          icon: note ? Undo2 : X,
          triggerProps: { onclick: () => dismiss(ondismiss) },
        })}
      {/if}
    </div>
  {/if}
</div>

<style>
  .item-arrive {
    animation: item-arrive 1200ms cubic-bezier(0.2, 0, 0, 1) both;
  }

  .item-ring {
    animation: item-ring 1200ms cubic-bezier(0.2, 0, 0, 1) both;
  }

  @keyframes item-arrive {
    from {
      transform: scale(0.6);
      opacity: 0;
    }

    25% {
      opacity: 1;
    }

    to {
      transform: scale(1);
      opacity: 1;
    }
  }

  @keyframes item-ring {
    from {
      transform: scale(0.6);
      opacity: 0.6;
    }

    to {
      transform: scale(2.2);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .item-arrive,
    .item-ring {
      animation: none;
    }

    .item-ring {
      display: none;
    }
  }
</style>
