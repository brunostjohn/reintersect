<script lang="ts">
  import type { CircleDraftChannel, ShownSkipReason } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import BringBackActions from "./BringBackActions.svelte";
  import BulkBar from "./BulkBar.svelte";
  import ChannelRow from "./ChannelRow.svelte";
  import DetailHeading from "./DetailHeading.svelte";
  import { skipReasonLabel } from "./evidenceCopy";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { CHANNEL_ROW_PX, GROUP_HEADING_PX } from "./workbenchView";

  type StayingRow =
    | {
        readonly key: string;
        readonly size: number;
        readonly reason: ShownSkipReason;
        readonly count: number;
      }
    | {
        readonly key: string;
        readonly size: number;
        readonly reason: ShownSkipReason;
        readonly channel: CircleDraftChannel;
      };

  const workbench = useWorkbench();
  const { draft } = workbench;

  const rows = $derived(
    Array.flatMap(draft.overview.staying, ({ reason, channels }): StayingRow[] => [
      { key: `reason:${reason}`, size: GROUP_HEADING_PX, reason, count: channels.length },
      ...Array.map(
        channels,
        (channel): StayingRow => ({ key: channel.id, size: CHANNEL_ROW_PX, reason, channel }),
      ),
    ]),
  );
</script>

<DetailHeading
  title={workbench.copy.staysIn}
  meta={m.chat_import_count_channels({ count: draft.overview.summary.staying })}
  description={workbench.editable ? m.chat_import_slack_description() : undefined}
/>

<BulkBar />

<VirtualRows {rows} label={workbench.copy.staysIn} class="px-2">
  {#snippet row(entry)}
    {#if "channel" in entry}
      {@const channel = entry.channel}
      {@const dated = entry.reason === "inactive"}
      <ChannelRow
        {channel}
        evidence={dated || entry.reason === "botFeed" ? workbench.evidence(channel.id) : ""}
        pinned
        lastActivity={!dated}
        selectable={workbench.editable}
      >
        {#snippet trailing()}
          {#if workbench.editable}
            <BringBackActions {channel} />
          {/if}
        {/snippet}
      </ChannelRow>
    {:else}
      <h3 class="flex h-10 items-end gap-2 px-3 pb-1.5 text-xs font-medium text-muted-foreground">
        <span>
          {skipReasonLabel({
            reason: entry.reason,
            windowDays: workbench.windowDays,
            copy: workbench.copy,
          })}
        </span>
        <span class="font-normal tabular-nums">{entry.count.toLocaleString()}</span>
      </h3>
    {/if}
  {/snippet}
</VirtualRows>
