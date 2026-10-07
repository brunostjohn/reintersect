<script lang="ts">
  import type { ChatRosterPeer } from "./types.ts";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Skeleton } from "@reintersect/ui";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
  import ChatRosterRows from "./ChatRosterRows.svelte";
  import { useChatRosterList } from "./chatRosterList.svelte";
  import { ROSTER_COPY, ROSTER_ROW_HEIGHT, rosterFrozenDate } from "./rosterPeers.ts";

  interface Props {
    teamId: string;
    peer: ChatRosterPeer;
  }

  const { teamId, peer }: Props = $props();

  const titleId = $props.id();
  const roster = useChatRosterList(() => ({ teamId, peer }));

  const copy = $derived(ROSTER_COPY[peer.provider]);
  const synced = $derived(peer.syncedAt !== null);
  const searchable = $derived(synced && (peer.rosterCount > 0 || roster.filtering));
</script>

{#snippet failure()}
  <div class="flex min-w-0 items-center justify-between gap-3">
    <p class="text-[13px] text-muted-foreground" role="alert">{m.connect_roster_load_failed()}</p>
    <Button variant="ghost" size="sm" class="shrink-0" onclick={roster.retry}>
      {m.common_actions_retry()}
    </Button>
  </div>
{/snippet}

<section aria-labelledby={titleId} class="space-y-3">
  <div class="flex min-w-0 items-center gap-2">
    <ChatPeerGlyph provider={peer.provider} class="size-3.5 shrink-0 text-muted-foreground" />
    <h2 id={titleId} class="min-w-0 truncate text-sm font-medium">
      {copy.title({ name: peer.displayName })}
    </h2>
    {#if synced && peer.rosterCount > 0}
      <span class="ml-auto shrink-0 text-[13px] tabular-nums text-muted-foreground">
        {m.connect_roster_count({ count: peer.rosterCount })}
      </span>
    {/if}
  </div>

  {#if peer.frozenAt !== null}
    <p class="text-[13px] text-muted-foreground">
      {m.connect_roster_frozen({ date: rosterFrozenDate(peer.frozenAt) })}
    </p>
  {/if}

  {#if !synced && peer.live}
    <p class="text-[13px] text-muted-foreground">{copy.syncing()}</p>
  {:else if synced}
    {#if searchable}
      <Input
        placeholder={m.connect_roster_search_placeholder()}
        aria-label={copy.searchLabel()}
        maxlength={SEARCH_TERM_MAX_LENGTH}
        class="h-9 rounded-md bg-transparent text-base md:max-w-80 md:text-[13px]"
        bind:value={roster.searchValue}
      />
    {/if}

    {#if roster.state.kind === "rows"}
      <ChatRosterRows
        rows={roster.rows}
        total={roster.total}
        label={copy.listLabel()}
        onEndReached={roster.loadMore}
      />
      {#if roster.failed}
        {@render failure()}
      {/if}
    {:else if roster.state.kind === "loading"}
      <div
        class="overflow-hidden rounded-xl border border-muted-foreground/20"
        role="status"
        aria-label={m.connect_roster_loading()}
        aria-busy="true"
      >
        {#each Array.from({ length: roster.state.rows }, (_, index) => index) as row (row)}
          <div class="flex items-center gap-3 px-4 sm:px-5" style:height="{ROSTER_ROW_HEIGHT}px">
            <Skeleton class="size-7 shrink-0 rounded-full" />
            <Skeleton class="h-3.5 w-32 max-w-[50%]" />
          </div>
        {/each}
      </div>
    {:else if roster.state.kind === "noMatch"}
      <p
        class="rounded-xl border border-muted-foreground/20 px-4 py-5 text-center text-[13px] text-muted-foreground"
      >
        {m.common_feedback_no_matches_for({ query: roster.state.search })}
      </p>
    {:else if roster.state.kind === "empty"}
      <p class="text-[13px] text-muted-foreground">{m.connect_roster_empty()}</p>
    {:else if roster.state.kind === "error"}
      {@render failure()}
    {/if}
  {/if}
</section>
