<script lang="ts">
  import ChatRosterSection from "./ChatRosterSection.svelte";
  import ReintersectRosterPeersState from "./ReintersectRosterPeersState.svelte";
  import ReintersectRosterSection from "./ReintersectRosterSection.svelte";
  import { useChatRosterPeers } from "./useChatRosterPeers.svelte";
  import { useReintersectRosterPeers } from "./useReintersectRosterPeers.svelte";

  interface Props {
    teamId: string;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const roster = useChatRosterPeers(() => teamId);
  const reintersect = useReintersectRosterPeers(() => teamId);
</script>

{#if roster.peers.length > 0 || reintersect.peers.length > 0 || !reintersect.complete || reintersect.error !== undefined}
  <div class={["space-y-10", className]}>
    {#each roster.peers as peer (peer.id)}
      <ChatRosterSection {teamId} {peer} />
    {/each}
    {#each reintersect.peers as peer (peer.id)}
      <ReintersectRosterSection {teamId} {peer} />
    {/each}
    {#if reintersect.peers.length === 0 || reintersect.error !== undefined}
      <ReintersectRosterPeersState complete={reintersect.complete} error={reintersect.error} />
    {/if}
  </div>
{/if}
