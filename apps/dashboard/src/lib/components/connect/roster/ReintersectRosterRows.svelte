<script lang="ts">
  import type { ReintersectRosterPageRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { ReintersectRosterList } from "./reintersectRosterList.svelte";
  import type { ReintersectRosterStartRow } from "./reintersectRosterTypes.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { CONNECT_ROSTER_PAGE_SIZE } from "@reintersect/zero";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { ROSTER_ROW_HEIGHT } from "./rosterPeers.ts";

  interface Props {
    roster: ReintersectRosterList;
    label: string;
  }

  const { roster, label }: Props = $props();

  const OVERSCAN = 8;

  let scroller = $state<HTMLDivElement>();
  let controller =
    $state.raw<ZeroVirtualListController<ReintersectRosterPageRow, ReintersectRosterStartRow>>();

  const framed = $derived((controller?.loadedRows.length ?? 0) > 0);
  const total = $derived(roster.total(controller));
</script>

{#snippet failure()}
  <div class="flex min-w-0 items-center justify-between gap-3">
    <p class="text-[13px] text-muted-foreground" role="alert">{m.connect_roster_load_failed()}</p>
    <Button variant="ghost" size="sm" class="shrink-0" onclick={roster.retry}>
      {m.common_actions_retry()}
    </Button>
  </div>
{/snippet}

<!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
<div
  bind:this={scroller}
  class={[
    framed &&
      "max-h-[min(50vh,22rem)] overflow-y-auto overscroll-contain rounded-xl border border-muted-foreground/20",
  ]}
  role={framed ? "list" : undefined}
  aria-label={framed ? label : undefined}
>
  <ZeroVirtualList
    bind:controller
    getScrollElement={() => scroller ?? null}
    listDir="forward"
    listContextParams={roster.listContextParams}
    getPageQuery={roster.getPageQuery}
    getSingleQuery={roster.getSingleQuery}
    toStartRow={roster.toStartRow}
    getRowKey={roster.getRowKey}
    pageSize={CONNECT_ROSTER_PAGE_SIZE}
    itemSize={ROSTER_ROW_HEIGHT}
    overscan={OVERSCAN}
  >
    {#snippet children(actor, index)}
      {@const name = actor.displayName ?? m.connect_roster_unnamed_person()}
      <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
      <div
        role="listitem"
        class="flex items-center gap-3 px-4 sm:px-5"
        style:height="{ROSTER_ROW_HEIGHT}px"
        aria-setsize={total}
        aria-posinset={index + 1}
      >
        <ExternalPersonAvatar
          id={actor.id}
          {name}
          imageUrl={actor.avatarUrl}
          sizes="28px"
          class="size-7 shrink-0"
        />
        <span class="min-w-0 truncate text-[13px] font-medium">{name}</span>
      </div>
    {/snippet}

    {#snippet listSkeleton()}
      <div
        class="overflow-hidden rounded-xl border border-muted-foreground/20"
        role="status"
        aria-label={m.connect_roster_loading()}
        aria-busy="true"
      >
        {#each Array.from({ length: roster.skeletonRows }, (_, index) => index) as row (row)}
          <div class="flex items-center gap-3 px-4 sm:px-5" style:height="{ROSTER_ROW_HEIGHT}px">
            <Skeleton class="size-7 shrink-0 rounded-full" />
            <Skeleton class="h-3.5 w-32 max-w-[50%]" />
          </div>
        {/each}
      </div>
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet empty()}
      {#if roster.search.length > 0}
        <p
          class="rounded-xl border border-muted-foreground/20 px-4 py-5 text-center text-[13px] text-muted-foreground"
        >
          {m.common_feedback_no_matches_for({ query: roster.search })}
        </p>
      {:else}
        <p class="text-[13px] text-muted-foreground">{m.connect_roster_empty()}</p>
      {/if}
    {/snippet}

    {#snippet error()}
      {#if !framed}
        {@render failure()}
      {/if}
    {/snippet}
  </ZeroVirtualList>
</div>

{#if framed && controller?.error !== undefined}
  {@render failure()}
{/if}
