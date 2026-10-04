<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentEventRow, FooterLayout } from "$lib/components/agents/model";
  import type { TurnHover } from "$lib/components/agents/turns";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import { cn, MessageKit } from "@reintersect/ui";
  import ContextCompactionRow from "$lib/components/agents/conversation/ContextCompactionRow.svelte";
  import { UserMessage } from "$lib/components/agents/messages";
  import {
    classifyAgentRow,
    isCompactionRowVisible,
    kickoffStartedWith,
    toCompactionRow,
  } from "$lib/components/agents/model";
  import ChainSegmentRow from "./ChainSegmentRow.svelte";
  import DataSegmentRow from "./DataSegmentRow.svelte";
  import ExecuteKickoffRow from "./ExecuteKickoffRow.svelte";
  import TextSegmentRow from "./TextSegmentRow.svelte";
  import TurnFooterRow from "./TurnFooterRow.svelte";
  import TurnHeadRow from "./TurnHeadRow.svelte";

  interface Props {
    core: ConversationListCore;
    event: AgentEventRow;
    nextEvent: AgentEventRow | null | undefined;
    controller: ZeroVirtualListController<AgentEventRow> | undefined;
    permalinkID: string | null;
    messageActions?: boolean;
    nowMs: number;
    footerLayouts?: ReadonlyMap<string, FooterLayout>;
    hover?: TurnHover;
  }

  const {
    core,
    event,
    nextEvent,
    controller,
    permalinkID,
    messageActions = true,
    nowMs,
    footerLayouts = new Map(),
    hover,
  }: Props = $props();

  const working = $derived(core.turnPhase === "working");
  const shape = $derived(classifyAgentRow(event));
  const compact = $derived(
    isCompactionRowVisible({
      row: nextEvent ? toCompactionRow(nextEvent) : null,
      working,
      nowMs,
    }),
  );
</script>

{#if shape.kind === "segment" || shape.kind === "turnHead"}
  {@const messageId =
    shape.kind === "segment" ? shape.row.assistantSegment.assistantMessageId : shape.messageId}

  <div
    class="contents"
    role="presentation"
    data-agent-turn={messageId}
    onpointerenter={() => hover?.enter(messageId)}
    onpointerleave={() => hover?.leave(messageId)}
    onfocusin={(event) => hover?.focus(messageId, event.target)}
    onfocusout={() => hover?.blur(messageId)}
  >
    {#if shape.kind === "segment"}
      {@const { row } = shape}
      {@const turn = core.turns.view(messageId, row.assistantSegment.assistantMessage)}

      {#if row.assistantSegment.kind === "chain"}
        <ChainSegmentRow {core} {turn} {row} />
      {:else if row.assistantSegment.kind === "text"}
        <TextSegmentRow {core} {turn} {row} />
      {:else if row.assistantSegment.kind === "footer"}
        <TurnFooterRow
          {core}
          {turn}
          {row}
          {compact}
          actions={messageActions}
          continuesBelow={turn.continuesBelow || footerLayouts.get(messageId) === "continuing"}
          revealed={hover?.revealed(messageId) ?? false}
          {controller}
        />
      {:else}
        <DataSegmentRow {core} {turn} {row} />
      {/if}
    {:else}
      <TurnHeadRow {messageId} {controller} {permalinkID} />
    {/if}
  </div>
{:else if shape.kind === "user"}
  <MessageKit.Root
    data-permalink-ring=""
    class={cn(
      "mx-auto flex w-full max-w-3xl isolate flex-col items-end gap-2 rounded-2xl px-0 md:px-[var(--agent-row-inset,1.5rem)]",
      compact ? "pb-2" : "pb-12",
    )}
  >
    <UserMessage {core} message={shape.row.message} meta={shape.row.meta} />
  </MessageKit.Root>
{:else if shape.kind === "execute"}
  <ExecuteKickoffRow
    kickoff={shape.kickoff}
    startedWith={kickoffStartedWith({
      kickoff: shape.kickoff,
      conversationType: core.conversationType,
      firstReply: nextEvent?.assistantMessage,
    })}
  />
{:else if shape.kind === "compaction"}
  <ContextCompactionRow
    row={shape.compaction}
    visible={isCompactionRowVisible({ row: shape.compaction, working, nowMs })}
  />
{/if}
