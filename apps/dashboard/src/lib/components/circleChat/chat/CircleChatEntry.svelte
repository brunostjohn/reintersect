<script module lang="ts">
  const NOT_SELECTABLE = {};
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatRow } from "$lib/components/circleChat/types";
  import type { ChatNeighbour, ConversationMark } from "./chatGrouping";
  import type { ChatStructure, RowRail } from "./chatStructure";
  import { Skeleton } from "@reintersect/ui";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import { proactiveAnchor } from "$lib/components/circleChat/machine/machineRows";
  import ProactiveAnnotation from "$lib/components/circleChat/machine/ProactiveAnnotation.svelte";
  import { ConversationLabelLine } from "$lib/components/circleChat/primitives";
  import MoveLinkRow from "$lib/components/dms/move/MoveLinkRow.svelte";
  import MoveRequestRow from "$lib/components/dms/move/MoveRequestRow.svelte";
  import CallRow from "./CallRow.svelte";
  import ChatCallEventRow from "./ChatCallEventRow.svelte";
  import ChatDaySeparator from "./ChatDaySeparator.svelte";
  import ChatRail from "./ChatRail.svelte";
  import ChatUnreadDivider from "./ChatUnreadDivider.svelte";
  import CircleChatRow from "./CircleChatRow.svelte";
  import {
    chatRowConversationId,
    chatRowKey,
    chatRowTime,
    continuesChatGroup,
    startsChatDay,
  } from "./chatGrouping";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { NO_RAIL, railHead } from "./chatStructure";
  import PostAnchorRow from "./PostAnchorRow.svelte";
  import "./chatFocus.css";

  interface Props {
    row: ChatRow | null;
    previous: ChatNeighbour;
    mark: ConversationMark;
    firstUnread?: boolean;
    now?: number;
    structure?: ChatStructure;
    rail?: RowRail;
    chipStatus?: boolean;
    annotate?: Snippet<[ChatRow]>;
  }

  const {
    row,
    previous,
    mark,
    firstUnread = false,
    now,
    structure = "inline",
    rail = NO_RAIL,
    chipStatus = true,
    annotate,
  }: Props = $props();

  const interaction = useChatInteraction();
  const { selection } = interaction.surface;

  const clearFocusInstead = (event: MouseEvent) => {
    if (event.button !== 0) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.type === "click") interaction.clearFocus();
  };

  const focusFromLabel = (event: MouseEvent, conversationId: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    interaction.toggleFocus(conversationId, "label");
  };
</script>

{#if row === null}
  <div class="flex gap-3 px-4 pb-0.5 pt-2" aria-hidden="true">
    <Skeleton class="size-8 shrink-0 rounded-full" />
    <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
      <Skeleton class="h-3 w-32" />
      <Skeleton class="h-3 w-3/4" />
    </div>
  </div>
{:else}
  {@const conversationId = chatRowConversationId(row)}
  {@const inline = structure === "inline"}
  {@const label = mark === "label" && !inline ? row.conversation : null}
  {@const topic = mark === "tag" || (inline && mark === "label") ? row.conversation : null}
  {@const day = startsChatDay({ row, previous })}
  {@const emphasis = interaction.emphasis(conversationId)}
  {@const dimmed = emphasis === "focusDimmed"}
  {@const key = chatRowKey(row)}
  {@const depth = dimmed ? interaction.depthOf(key) : undefined}
  {@const returning = emphasis === "full" ? interaction.returnDepthOf(key) : undefined}
  {@const grouped = continuesChatGroup({
    row,
    previous,
    mark: inline ? "none" : mark,
    firstUnread,
  })}
  {@const selecting = selection?.active === true}
  {@const selectable =
    selecting && row.kind === "message" && selection?.isSelectable(row) === true}
  {@const selected = selectable && selection?.isSelected(key) === true}

  <div class="relative" data-chat-entry="">
    {#if structure === "rail"}
      <ChatRail
        {rail}
        head={railHead({
          dividers: Number(day) + Number(firstUnread),
          labelled: label !== null,
          kind: row.kind,
          grouped,
          replying: row.kind === "message" && (row.replyTo !== null || row.invocation != null),
        })}
      />
    {/if}

    {#if day}
      <ChatDaySeparator at={chatRowTime(row)} {now} />
    {/if}

    {#if firstUnread}
      <ChatUnreadDivider />
    {/if}

    <div
      {@attach interaction.trackRow}
      data-chat-row={key}
      data-chat-emphasis={emphasis}
      data-chat-depth={depth?.depth}
      data-chat-side={depth?.side ?? undefined}
      data-chat-return={returning?.depth || undefined}
      data-chat-conversation={conversationId ?? undefined}
      data-chat-selectable={selectable ? "" : undefined}
      data-chat-skipped={selecting && !selectable ? "" : undefined}
      data-chat-selected={selected ? "" : undefined}
      {...selectable ? { role: "checkbox", "aria-checked": selected, tabindex: 0 } : NOT_SELECTABLE}
      onpointerdowncapture={dimmed ? clearFocusInstead : undefined}
      onclickcapture={dimmed ? clearFocusInstead : undefined}
    >
      <div inert={dimmed} class={dimmed ? "pointer-events-none" : undefined}>
        {#if label}
          <div in:reveal data-chat-label-slot="">
            <ConversationLabelLine
              {label}
              variant={structure === "labels" ? "rule" : "quiet"}
              focused={interaction.isFocused(label.conversationId)}
              onopen={(event) => focusFromLabel(event, label.conversationId)}
              onjump={interaction.jumpToMessage}
            />
          </div>
        {/if}

        {#if row.kind === "message" && row.proactive}
          <ProactiveAnnotation
            {row}
            proactive={row.proactive}
            anchor={proactiveAnchor({ row, previous })}
          />
        {:else if row.kind === "message"}
          <CircleChatRow {row} {grouped} {structure} tag={topic} tagStatus={inline && chipStatus} />
        {:else if row.kind === "anchor"}
          <PostAnchorRow {row} {now} />
        {:else if row.kind === "call"}
          <CallRow {row} />
        {:else if row.event.kind === "call"}
          <ChatCallEventRow {row} event={row.event} />
        {:else if row.event.kind === "moveRequest"}
          <MoveRequestRow {row} event={row.event} {now} />
        {:else if row.event.kind === "moveLink"}
          <MoveLinkRow {row} event={row.event} />
        {:else}
          <div class="h-2" aria-hidden="true"></div>
        {/if}

        {@render annotate?.(row)}
      </div>
    </div>
  </div>
{/if}
