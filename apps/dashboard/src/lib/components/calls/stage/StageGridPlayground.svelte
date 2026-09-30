<script lang="ts">
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { makeParticipants } from "$lib/components/calls/stories/fixtures";
  import { withCameras } from "$lib/components/calls/stories/storyTrack";
  import StageGrid from "./StageGrid.svelte";

  interface Props {
    count: number;
    speakingIndex?: number;
  }

  const { count, speakingIndex }: Props = $props();

  let pinnedIdentity = $state<string | null>(null);
  let page = $state(0);

  const participants = $derived(
    withCameras(makeParticipants(count)).map((participant, index) =>
      index === speakingIndex ? { ...participant, isSpeaking: true } : participant,
    ),
  );
</script>

<CallStoryFrame class="h-[640px] w-full p-3">
  <StageGrid
    bind:page
    {participants}
    {pinnedIdentity}
    localIdentity="member:self"
    onPin={(identity) => (pinnedIdentity = identity)}
  />
</CallStoryFrame>
