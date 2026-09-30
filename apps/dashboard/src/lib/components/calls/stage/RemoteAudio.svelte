<script lang="ts">
  import type { Track } from "livekit-client";
  import type { CallParticipantView } from "$lib/components/calls/types";
  import { attachTrack } from "$lib/components/calls/room/trackAttach";

  interface Props {
    participants: readonly CallParticipantView[];
  }

  const { participants }: Props = $props();

  const sources = $derived(
    participants
      .filter(({ isLocal }) => !isLocal)
      .flatMap(({ identity, micTrack, screenAudioTrack }) => [
        { key: `${identity}:microphone`, track: micTrack },
        { key: `${identity}:screen`, track: screenAudioTrack },
      ])
      .filter((source): source is { key: string; track: Track } => source.track !== null),
  );
</script>

<div class="hidden" aria-hidden="true">
  {#each sources as source (source.key)}
    <!-- biome-ignore lint/a11y/useMediaCaption: remote call audio is live speech with no caption track -->
    <audio autoplay {@attach attachTrack(source.track)}></audio>
  {/each}
</div>
