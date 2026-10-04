<script lang="ts">
  import type { DraftSearchResult } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import BringBackActions from "./BringBackActions.svelte";
  import BulkBar from "./BulkBar.svelte";
  import ChannelRow from "./ChannelRow.svelte";
  import { circleKeyOf } from "./circleDraftGroup";
  import { destinationLabel } from "./evidenceCopy";
  import { livePlacement } from "./pickerModel";
  import RowMenuButton from "./RowMenuButton.svelte";
  import VirtualRows from "./VirtualRows.svelte";
  import { useWorkbench } from "./workbench.svelte";
  import { CHANNEL_ROW_PX } from "./workbenchView";

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  const query = $derived(ui.query.trim());
  const results = $derived(draft.review.search(query));
  const rows = $derived(
    Array.map(results, (result) => ({ key: result.channel.id, size: CHANNEL_ROW_PX, result })),
  );

  const circleOf = ({ placement }: DraftSearchResult) =>
    Option.match(circleKeyOf(placement), { onNone: () => "", onSome: actions.circleName });

  const destination = (result: DraftSearchResult) =>
    destinationLabel({
      placement: result.placement,
      circle: circleOf(result),
      included: Option.isSome(livePlacement(draft, result.channel.id)),
      copy: workbench.copy,
    });

  const categoryRepeatsCircle = (result: DraftSearchResult) =>
    result.channel.categoryName?.trim().toLocaleLowerCase() ===
    circleOf(result).trim().toLocaleLowerCase();
</script>

<header class="flex flex-col gap-1 border-b border-border/70 px-4 py-3.5 sm:px-5">
  <h2
    class="rounded-md text-base font-semibold tracking-[-0.01em] tabular-nums outline-none"
    tabindex="-1"
    aria-live="polite"
    {@attach ui.focus.heading}
  >
    {results.length === 0
      ? m.chat_import_search_empty({ query })
      : m.chat_import_search_results({ count: results.length, query })}
  </h2>
</header>

<BulkBar />

{#if rows.length > 0}
  <VirtualRows {rows} label={m.chat_import_search_label()} class="px-2">
    {#snippet row({ result })}
      {@const channel = result.channel}
      <ChannelRow
        {channel}
        evidence={workbench.evidence(channel.id)}
        destination={destination(result)}
        hideCategory={categoryRepeatsCircle(result)}
        flagged={workbench.editable && draft.review.isFlagged(channel.id)}
        pinned
        selectable={workbench.editable}
      >
        {#snippet trailing()}
          {#if workbench.editable}
            {#if Option.isNone(livePlacement(draft, channel.id))}
              <BringBackActions {channel} />
            {:else}
              <RowMenuButton {channel} />
            {/if}
          {/if}
        {/snippet}
      </ChannelRow>
    {/snippet}
  </VirtualRows>
{/if}
