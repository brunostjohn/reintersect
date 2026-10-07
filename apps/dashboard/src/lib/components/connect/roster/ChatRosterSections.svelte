<script lang="ts">
  import ChatRosterSection from "./ChatRosterSection.svelte";
  import { useChatRosterPeers } from "./useChatRosterPeers.svelte";

  interface Props {
    teamId: string;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const roster = useChatRosterPeers(() => teamId);
</script>

{#if roster.peers.length > 0}
  <div class={["space-y-10", className]}>
    {#each roster.peers as peer (peer.id)}
      <ChatRosterSection {teamId} {peer} />
    {/each}
  </div>
{/if}
