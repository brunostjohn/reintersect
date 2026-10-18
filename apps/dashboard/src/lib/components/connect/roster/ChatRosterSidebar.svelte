<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import ReintersectRosterSidebar from "./ReintersectRosterSidebar.svelte";
  import { ROSTER_COPY } from "./rosterPeers.ts";
  import { useChatRosterPeers } from "./useChatRosterPeers.svelte";

  interface Props {
    teamId: string;
    slug: string;
  }

  const { teamId, slug }: Props = $props();

  const SIDEBAR_ROSTER_LIMIT = 8;

  const roster = useChatRosterPeers(() => teamId);
  const peer = $derived(roster.live);
  const people = useZeroQuery(() =>
    peer === undefined
      ? undefined
      : queries.connect.roster({ teamId, peerId: peer.id, limit: SIDEBAR_ROSTER_LIMIT }),
  );
  const rows = $derived(people.current ?? []);
</script>

{#if peer && rows.length > 0}
  {@const copy = ROSTER_COPY[peer.provider]}
  <div class="mt-6" data-testid="circle-sidebar-chat-roster">
    <p
      class="mb-3 truncate text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground"
    >
      {copy.title({ name: peer.displayName })}
    </p>
    <ul class="flex w-full flex-col gap-1" aria-label={copy.listLabel()}>
      {#each rows as person (person.id)}
        <li class="flex min-w-0 items-center gap-2.5 px-1 py-1">
          <ExternalPersonAvatar
            id={person.actorId ?? person.id}
            name={person.displayName}
            imageUrl={person.avatarUrl}
            sizes="24px"
            class="size-6 shrink-0"
          />
          <p class="flex min-w-0 items-center gap-1.5 text-sm">
            <span class="min-w-0 truncate">{person.displayName}</span>
            <ChatPeerGlyph provider={peer.provider} class="size-3 shrink-0 text-muted-foreground" />
          </p>
        </li>
      {/each}
      {#if peer.rosterCount > rows.length}
        <li>
          <a
            href={resolve(`/settings/circle/${slug}/members`)}
            class="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/25 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
              <Ellipsis class="size-3.5" />
            </span>
            <span>{m.connect_roster_sidebar_show_all({ count: peer.rosterCount })}</span>
          </a>
        </li>
      {/if}
    </ul>
  </div>
{/if}

<ReintersectRosterSidebar {teamId} {slug} />
