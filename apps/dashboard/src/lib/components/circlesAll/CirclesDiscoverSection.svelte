<script module lang="ts">
  const CIRCLE_ROW_PX = 40;

  const CIRCLE_TWO_LINE_ROW_PX = 56;

  const DISCOVER_PREVIEW = 5;

  const HEADING_ID = "circles-section-discover";
</script>

<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import type { CircleDiscoverRow } from "@reintersect/zero";
  import type { CircleDiscoverList } from "./circleDiscoverList.svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, useIsPhone } from "@reintersect/ui";
  import { CIRCLES_DISCOVER_PAGE_SIZE } from "@reintersect/zero";
  import { Array } from "effect";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { testIdProps } from "$lib/utils";
  import CircleListRow from "./CircleListRow.svelte";
  import CirclesSkeleton from "./CirclesSkeleton.svelte";

  interface Props {
    list: CircleDiscoverList;
    connectPeers: ReadonlyMap<string, OwnConnectPeer>;
    now: number;
    selecting: boolean;
    selectedIds: ReadonlySet<string>;
    onToggleSelect: (teamId: string) => void;
  }

  const { list, connectPeers, now, selecting, selectedIds, onToggleSelect }: Props = $props();

  const appShell = useAppShellContext();
  const phone = useIsPhone();

  const previewing = $derived(!list.expanded && list.rows.length > DISCOVER_PREVIEW);
  const shown = $derived(Array.take(list.rows, DISCOVER_PREVIEW));

  const estimate = (row: CircleDiscoverRow) =>
    phone.current && (list.entryOf(row)?.line.kind ?? "none") !== "none"
      ? CIRCLE_TWO_LINE_ROW_PX
      : CIRCLE_ROW_PX;
</script>

{#snippet circleRow(row: CircleDiscoverRow)}
  {@const entry = list.entryOf(row)}
  {#if entry}
    <CircleListRow
      signal={entry.signal}
      line={entry.line}
      {now}
      {selecting}
      selected={selectedIds.has(entry.signal.teamId)}
      connectPeer={connectPeers.get(entry.signal.teamId)}
      {onToggleSelect}
    />
  {:else}
    <div class="h-10" aria-hidden="true"></div>
  {/if}
{/snippet}

{#snippet failed()}
  <div class="flex flex-col items-start gap-3 py-2 text-sm text-muted-foreground" role="alert">
    <p class="flex items-center gap-2">
      <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
      {m.circles_all_load_failed()}
    </p>
    <Button variant="secondary" onclick={list.retry}>{m.common_actions_try_again()}</Button>
  </div>
{/snippet}

<section
  aria-labelledby={HEADING_ID}
  class="flex flex-col gap-1"
  {...testIdProps("circlesSection-discover")}
>
  <div class="flex h-8 items-center gap-2">
    <h2 id={HEADING_ID} class="text-xs font-semibold uppercase text-muted-foreground">
      {m.circles_all_section_discover()}
    </h2>
    {#if list.rows.length > 0}
      <span class="text-xs tabular-nums text-muted-foreground">{list.count}</span>
    {/if}
  </div>
  {#if list.error && list.rows.length === 0}
    {@render failed()}
  {:else if list.expanded}
    <ZeroVirtualList
      bind:controller={list.controller}
      getScrollElement={() => appShell.mainContent}
      listContextParams={list.listContextParams}
      getPageQuery={list.getPageQuery}
      getSingleQuery={list.getSingleQuery}
      toStartRow={list.toStartRow}
      getRowKey={list.getRowKey}
      pageSize={CIRCLES_DISCOVER_PAGE_SIZE}
      itemSize={CIRCLE_ROW_PX}
      estimateRowSize={estimate}
    >
      {#snippet children(row)}
        {@render circleRow(row)}
      {/snippet}

      {#snippet listSkeleton()}
        <CirclesSkeleton rows={Math.min(list.rows.length, DISCOVER_PREVIEW)} />
      {/snippet}

      {#snippet edgeIndicator()}
        <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
      {/snippet}

      {#snippet error()}
        {@render failed()}
      {/snippet}
    </ZeroVirtualList>
  {:else}
    <ul class="flex flex-col">
      {#each shown as row (row.id)}
        <li>{@render circleRow(row)}</li>
      {/each}
    </ul>
  {/if}
  {#if previewing}
    <button
      type="button"
      class="-ml-2 flex h-8 w-fit items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
      onclick={list.expand}
    >
      {m.circles_all_show_more()}
    </button>
  {/if}
</section>
