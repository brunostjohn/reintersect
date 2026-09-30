<script lang="ts">
  import type { CallTranscriptLine } from "$lib/components/calls/types";
  import { onMount } from "svelte";
  import { reduceTranscript, rewindLines } from "$lib/components/calls/room/transcriptBuffer";
  import { playCaptionScript } from "$lib/components/calls/stories/captionFixtures";
  import CallCaptions from "./CallCaptions.svelte";
  import LiveStoryStage from "./LiveStoryStage.svelte";

  let transcript = $state.raw<readonly CallTranscriptLine[]>([]);

  const turn = $derived(rewindLines(transcript).at(-1) ?? null);

  onMount(() => playCaptionScript((line) => (transcript = reduceTranscript(transcript, line))));
</script>

<LiveStoryStage>
  <CallCaptions {turn} />
</LiveStoryStage>
