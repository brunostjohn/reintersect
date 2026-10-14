<script lang="ts">
  import type { ChatRosterPeer } from "./types.ts";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import { m } from "@reintersect/copy/messages";
  import { Input } from "@reintersect/ui";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
  import ChatRosterRows from "./ChatRosterRows.svelte";
  import { useChatRosterList } from "./chatRosterList.svelte";
  import { ROSTER_COPY, rosterFrozenDate } from "./rosterPeers.ts";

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

    <ChatRosterRows {roster} label={copy.listLabel()} />
  {/if}
</section>
