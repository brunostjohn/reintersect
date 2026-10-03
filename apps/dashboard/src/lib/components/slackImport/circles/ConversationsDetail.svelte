<script lang="ts">
  import type { CircleDraftChannel, DraftCircle, DraftFoldGroup } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import BulkBar from "./BulkBar.svelte";
  import ChannelRow from "./ChannelRow.svelte";
  import { circleDisplayName } from "./circleDraftGroup";
  import DetailHeading from "./DetailHeading.svelte";
  import RowMenuButton from "./RowMenuButton.svelte";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { CHANNEL_ROW_PX, GROUP_HEADING_PX } from "./workbenchView";

  type ConversationRow =
    | { readonly key: string; readonly size: number; readonly circle: DraftCircle }
    | { readonly key: string; readonly size: number; readonly channel: CircleDraftChannel };

  const workbench = useWorkbench();
  const { draft, ui } = workbench;

  const groupRows = ({ circle, channels }: DraftFoldGroup): ConversationRow[] => [
    { key: `circle:${circle.key}`, size: GROUP_HEADING_PX, circle },
    ...channels.map((channel) => ({ key: channel.id, size: CHANNEL_ROW_PX, channel })),
  ];

  const rows = $derived(
    Array.flatMap(
      Array.filter(draft.overview.folds, ({ circle }) => circle.included),
      groupRows,
    ),
  );
</script>

<DetailHeading
  title={m.slack_import_nav_conversations()}
  meta={m.slack_import_count_channels({ count: draft.overview.summary.conversations })}
  description={m.slack_import_folded_description()}
/>

<BulkBar />

<VirtualRows {rows} label={m.slack_import_nav_conversations()} class="px-2">
  {#snippet row(entry)}
    {#if "circle" in entry}
      <div class="flex h-10 items-end px-1 pb-1">
        <button
          type="button"
          class="flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => ui.open({ kind: "circle", key: entry.circle.key }, true)}
        >
          <span class="text-sm leading-none" aria-hidden="true">{entry.circle.emoji}</span>
          <span class="truncate">{circleDisplayName(entry.circle)}</span>
          <span class="font-normal tabular-nums">{entry.circle.folds.length.toLocaleString()}</span>
        </button>
      </div>
    {:else}
      {@const channel = entry.channel}
      {@const reason = channel.decision === "fold" ? channel.proposedReason : null}
      <ChannelRow
        {channel}
        evidence={reason ?? ""}
        flagged={workbench.editable && draft.review.isFlagged(channel.id)}
        pinned={reason !== null}
        selectable={workbench.editable}
      >
        {#snippet trailing()}
          {#if workbench.editable}
            <RowMenuButton {channel} />
          {/if}
        {/snippet}
      </ChannelRow>
    {/if}
  {/snippet}
</VirtualRows>
