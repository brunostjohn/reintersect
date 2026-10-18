<script lang="ts">
  import type { ReintersectRosterPeer } from "./reintersectRosterTypes.ts";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { ReintersectMark, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { ROSTER_SKELETON_ROWS } from "./rosterPeers.ts";
  import { useReintersectRosterCount } from "./useReintersectRosterCount.svelte";

  interface Props {
    teamId: string;
    peer: ReintersectRosterPeer;
    slug: string;
  }

  const { teamId, peer, slug }: Props = $props();

  const SIDEBAR_ROSTER_LIMIT = 8;

  const titleId = $props.id();
  const count = useReintersectRosterCount(() => ({ teamId, peer }));
  const people = useZeroQuery(() =>
    queries.connect.reintersectRoster({ teamId, peerId: peer.id, limit: SIDEBAR_ROSTER_LIMIT }),
  );
  const rows = $derived(people.stale ? [] : (people.current ?? []));
  const error = $derived(people.stale ? undefined : people.error);
  const complete = $derived(people.complete && !people.stale);
  const showAll = $derived(
    rows.length > 0 &&
      (count.current === undefined || count.current.capped || count.current.value > rows.length),
  );
</script>

<section aria-labelledby={titleId} class="mt-6" data-testid="circle-sidebar-reintersect-roster">
  <div class="mb-3 flex min-w-0 items-center gap-2">
    <h2
      id={titleId}
      class="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground"
    >
      {m.connect_roster_title_reintersect({ name: peer.displayName })}
    </h2>
    {#if count.current !== undefined}
      <span class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
        {#if count.current.capped}
          {m.connect_roster_count_capped({ count: count.current.value })}
        {:else}
          {m.connect_roster_count({ count: count.current.value })}
        {/if}
      </span>
    {/if}
  </div>

  {#if rows.length > 0}
    <ul
      class="flex w-full flex-col gap-1"
      aria-label={m.connect_roster_list_label_reintersect({ name: peer.displayName })}
      aria-busy={!complete}
    >
      {#each rows as actor (actor.id)}
        {@const name = actor.displayName ?? m.connect_roster_unnamed_person()}
        <li class="flex min-w-0 items-center gap-2.5 px-1 py-1">
          <ExternalPersonAvatar
            id={actor.id}
            {name}
            imageUrl={actor.avatarUrl}
            sizes="24px"
            class="size-6 shrink-0"
          />
          <p class="flex min-w-0 items-center gap-1.5 text-sm">
            <span class="min-w-0 truncate">{name}</span>
            <ReintersectMark class="size-3 shrink-0 text-muted-foreground" />
          </p>
        </li>
      {/each}
    </ul>
  {:else if !complete && error === undefined}
    <div role="status" aria-label={m.connect_roster_loading()} aria-busy="true" class="space-y-3">
      {#each Array.from({ length: ROSTER_SKELETON_ROWS }, (_, index) => index) as row (row)}
        <div class="flex items-center gap-2.5 px-1">
          <Skeleton class="size-6 shrink-0 rounded-full" />
          <Skeleton class="h-3.5 w-28 max-w-[60%]" />
        </div>
      {/each}
    </div>
  {:else if error === undefined}
    <p class="text-[13px] text-muted-foreground">{m.connect_roster_empty()}</p>
  {/if}

  {#if error !== undefined}
    <p role="alert" class="mt-2 text-[13px] text-muted-foreground">
      {m.connect_roster_load_failed()}
    </p>
  {/if}

  {#if showAll || error !== undefined}
    <a
      href={resolve(`/settings/circle/${slug}/members`)}
      class="mt-1 flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/25 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
        <Ellipsis class="size-3.5" />
      </span>
      <span>{m.connect_roster_reintersect_show_all()}</span>
    </a>
  {/if}
</section>
