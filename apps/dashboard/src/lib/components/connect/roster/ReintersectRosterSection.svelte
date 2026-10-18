<script lang="ts">
  import type { ReintersectRosterPeer } from "./reintersectRosterTypes.ts";
  import { m } from "@reintersect/copy/messages";
  import { Input, ReintersectMark } from "@reintersect/ui";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
  import ReintersectRosterRows from "./ReintersectRosterRows.svelte";
  import { useReintersectRosterList } from "./reintersectRosterList.svelte";

  interface Props {
    teamId: string;
    peer: ReintersectRosterPeer;
  }

  const { teamId, peer }: Props = $props();

  const titleId = $props.id();
  const roster = useReintersectRosterList(() => ({ teamId, peer }));
</script>

<section aria-labelledby={titleId} class="space-y-3" data-testid="reintersect-roster-section">
  <div class="flex min-w-0 items-center gap-2">
    <ReintersectMark class="size-3.5 shrink-0 text-muted-foreground" />
    <h2 id={titleId} class="min-w-0 truncate text-sm font-medium">
      {m.connect_roster_title_reintersect({ name: peer.displayName })}
    </h2>
    {#if roster.count !== undefined}
      <span class="ml-auto shrink-0 text-[13px] tabular-nums text-muted-foreground">
        {#if roster.count.capped}
          {m.connect_roster_count_capped({ count: roster.count.value })}
        {:else}
          {m.connect_roster_count({ count: roster.count.value })}
        {/if}
      </span>
    {/if}
  </div>

  <Input
    placeholder={m.connect_roster_search_placeholder()}
    aria-label={m.connect_roster_search_label_reintersect({ name: peer.displayName })}
    maxlength={SEARCH_TERM_MAX_LENGTH}
    class="h-9 rounded-md bg-transparent text-base md:max-w-80 md:text-[13px]"
    bind:value={roster.searchValue}
  />

  <ReintersectRosterRows
    {roster}
    label={m.connect_roster_list_label_reintersect({ name: peer.displayName })}
  />
</section>
