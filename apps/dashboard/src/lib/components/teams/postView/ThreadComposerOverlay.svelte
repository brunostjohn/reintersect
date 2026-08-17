<script lang="ts">
  import type { OverlayGeometry } from "$lib/components/zero";
  import ThreadComposerHost from "$lib/components/teams/postView/ThreadComposerHost.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";

  interface Props {
    postId: string;
    teamId: string;
    geometry: OverlayGeometry;
  }

  const { postId, teamId, geometry }: Props = $props();

  const composer = useThreadComposerState();
</script>

{#each composer.openIds as rootReplyId (rootReplyId)}
  <ThreadComposerHost {postId} {teamId} {rootReplyId} {geometry} />
{/each}
