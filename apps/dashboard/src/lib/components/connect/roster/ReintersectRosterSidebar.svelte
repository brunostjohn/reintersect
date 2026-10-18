<script lang="ts">
  import ReintersectRosterPeerSidebar from "./ReintersectRosterPeerSidebar.svelte";
  import ReintersectRosterPeersState from "./ReintersectRosterPeersState.svelte";
  import { useReintersectRosterPeers } from "./useReintersectRosterPeers.svelte";

  interface Props {
    teamId: string;
    slug: string;
  }

  const { teamId, slug }: Props = $props();

  const roster = useReintersectRosterPeers(() => teamId);
</script>

{#each roster.peers as peer (peer.id)}
  <ReintersectRosterPeerSidebar {teamId} {slug} {peer} />
{/each}

{#if roster.error !== undefined || (roster.peers.length === 0 && !roster.complete)}
  <div class="mt-6">
    <ReintersectRosterPeersState complete={roster.complete} error={roster.error} />
  </div>
{/if}
