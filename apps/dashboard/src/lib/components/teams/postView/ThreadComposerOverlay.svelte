<script lang="ts">
  import type { OverlayGeometry } from "$lib/components/zero";
  import ThreadComposerHost from "$lib/components/teams/postView/ThreadComposerHost.svelte";
  import { useThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";

  interface Props {
    postId: string;
    geometry: OverlayGeometry;
  }

  const { postId, geometry }: Props = $props();

  const composer = useThreadComposerState();
</script>

{#each composer.openIds as rootReplyId (rootReplyId)}
  <ThreadComposerHost {postId} {rootReplyId} {geometry} />
{/each}
