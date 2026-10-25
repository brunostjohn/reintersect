<script lang="ts">
  import type { CallParticipantView, CallVoice } from "$lib/components/calls/types";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { ROOM_TRANSCRIPT } from "$lib/components/calls/stories/roomFixtures";
  import ParticipantTile from "./ParticipantTile.svelte";
  import { provideTileVoices } from "./tileVoices.svelte";

  interface Props {
    participant: CallParticipantView;
    voices: readonly CallVoice[];
    size?: "grid" | "strip" | "spotlight";
  }

  const { participant, voices, size = "grid" }: Props = $props();

  provideTileVoices(() => ({ voices, transcript: ROOM_TRANSCRIPT }));
</script>

<CallStoryFrame class="p-6">
  <ParticipantTile
    {participant}
    pinned={false}
    {size}
    onPin={() => undefined}
    class={size === "strip" ? "w-48" : "w-[480px]"}
  />
</CallStoryFrame>
