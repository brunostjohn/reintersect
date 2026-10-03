<script lang="ts">
  import type { CircleDraftChannel } from "./types";
  import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import BulkBar from "./BulkBar.svelte";
  import ChannelRow from "./ChannelRow.svelte";
  import DetailHeading from "./DetailHeading.svelte";
  import { reviewLine } from "./evidenceCopy";
  import { livePlacement } from "./pickerModel";
  import { ROW_ACTION_CLASS } from "./rowStyles";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { CHANNEL_ROW_PX, GROUP_HEADING_PX } from "./workbenchView";

  interface ReviewRow {
    readonly key: string;
    readonly size: number;
    readonly channel: Option.Option<CircleDraftChannel>;
  }

  const { draft, ui, actions } = useWorkbench();

  const SHOW_ALL_KEY = "review:show-all";

  const flagged = $derived(draft.review.worthALook);
  const shown = $derived(ui.showAllReview ? flagged.all : flagged.top);
  const rows = $derived(
    Array.appendAll(
      Array.map(
        shown,
        (channel): ReviewRow => ({
          key: channel.id,
          size: CHANNEL_ROW_PX,
          channel: Option.some(channel),
        }),
      ),
      shown.length < flagged.total
        ? [{ key: SHOW_ALL_KEY, size: GROUP_HEADING_PX, channel: Option.none() }]
        : [],
    ),
  );

  const circleKey = (id: string) => Option.map(livePlacement(draft, id), ({ key }) => key);

  const reason = (id: string) =>
    Option.match(livePlacement(draft, id), {
      onNone: () => "",
      onSome: ({ kind, key }) =>
        reviewLine({
          evidence: draft.review.evidenceFor(id),
          circle: actions.circleName(key),
          kind,
        }),
    });

  const looksRight = (id: string, origin: HTMLElement) => {
    ui.focus.keep(origin);
    Option.map(circleKey(id), (key) => actions.looksRight(id, key));
  };

  const showAll = (origin: HTMLElement) => {
    ui.focus.keep(origin);
    ui.showAllFlagged();
  };
</script>

<DetailHeading
  title={m.slack_import_nav_worth_a_look()}
  meta={m.slack_import_count_channels({ count: flagged.total })}
  description={m.slack_import_review_description()}
/>

<BulkBar />

<VirtualRows {rows} label={m.slack_import_nav_worth_a_look()} class="px-2">
  {#snippet row(entry)}
    {#if Option.isSome(entry.channel)}
      {@const channel = entry.channel.value}
      <ChannelRow {channel} evidence={reason(channel.id)} flagged lastActivity={false} selectable>
        {#snippet trailing()}
          <button
            type="button"
            class={ROW_ACTION_CLASS}
            onclick={(event) => looksRight(channel.id, event.currentTarget)}
          >
            <Check class="size-3.5" aria-hidden="true" />
            <span class="sr-only @xl/rows:not-sr-only">{m.slack_import_looks_right()}</span>
          </button>
          <button
            type="button"
            class={ROW_ACTION_CLASS}
            aria-haspopup="dialog"
            onclick={(event) =>
              ui.picker.show(event.currentTarget, {
                kind: "move",
                ids: [channel.id],
                mode: "channels",
                bulk: false,
              })}
          >
            <ArrowRightLeft class="size-3.5" aria-hidden="true" />
            <span class="sr-only @xl/rows:not-sr-only">{m.slack_import_move_to()}</span>
          </button>
        {/snippet}
      </ChannelRow>
    {:else}
      <div class="flex h-10 items-center px-3">
        <button
          type="button"
          class={ROW_ACTION_CLASS}
          onclick={(event) => showAll(event.currentTarget)}
        >
          {m.slack_import_review_show_all({ count: flagged.total })}
        </button>
      </div>
    {/if}
  {/snippet}
</VirtualRows>
