<script lang="ts">
  import type { DraftCircle } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox } from "@reintersect/ui";
  import { Array } from "effect";
  import BulkBar from "./BulkBar.svelte";
  import ChannelRow from "./ChannelRow.svelte";
  import CircleDetailHeader from "./CircleDetailHeader.svelte";
  import { circleDisplayName } from "./circleDraftGroup";
  import EmptyCircle from "./EmptyCircle.svelte";
  import RowMenuButton from "./RowMenuButton.svelte";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { CHANNEL_ROW_PX } from "./workbenchView";

  interface Props {
    circle: DraftCircle;
  }

  const { circle }: Props = $props();

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  const label = $derived(circleDisplayName(circle));
  const rows = $derived(
    Array.map(circle.channels, (channel) => ({ key: channel.id, size: CHANNEL_ROW_PX, channel })),
  );
  const ids = $derived(Array.map(circle.channels, ({ id }) => id));
  const selectedHere = $derived(Array.filter(ids, draft.selection.has).length);
  const allSelected = $derived(rows.length > 0 && selectedHere === rows.length);
</script>

<CircleDetailHeader {circle} />

{#if rows.length > 0 && workbench.editable}
  <div
    class="flex h-9 shrink-0 items-center gap-3 border-b border-border/50 px-5 text-xs text-muted-foreground tabular-nums"
  >
    <Checkbox
      checked={allSelected}
      indeterminate={selectedHere > 0 && !allSelected}
      onCheckedChange={() => (allSelected ? actions.deselect(ids) : actions.selectAll(ids))}
      onkeydown={ui.focus.escapeToBulkBar}
      aria-label={m.slack_import_select_all({ circle: label })}
    />
    <span>{m.slack_import_count_channels({ count: rows.length })}</span>
  </div>
{/if}

<BulkBar />

{#if rows.length > 0}
  <VirtualRows {rows} {label} class="px-2">
    {#snippet row({ channel })}
      <ChannelRow
        {channel}
        evidence={workbench.evidence(channel.id)}
        flagged={workbench.editable && draft.review.isFlagged(channel.id)}
        selectable={workbench.editable}
      >
        {#snippet trailing()}
          {#if workbench.editable}
            <RowMenuButton {channel} />
          {/if}
        {/snippet}
      </ChannelRow>
    {/snippet}
  </VirtualRows>
{:else}
  <EmptyCircle {circle} />
{/if}
