<script lang="ts">
  import type {
    RecapVoice,
    RecapVoiceParticipantSource,
    RecapVoiceQuotes,
    VoiceClipLoader,
  } from "./types";
  import { getContext, setContext } from "svelte";
  import {
    VOICE_LABEL_REJECTIONS,
    type VoiceLabelRejection,
  } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import RecapVoices from "./RecapVoices.svelte";
  import { useRecapVoices } from "./useRecapVoices.svelte";
  import VoiceLabeling from "./VoiceLabeling.svelte";
  import { VOICE_STORY_CALL_ID, VOICE_STORY_TEAM } from "./voiceLabelingStoryFixtures";

  interface Props {
    voices: readonly RecapVoice[];
    quotes: RecapVoiceQuotes;
    loadClip: VoiceClipLoader;
    rejection?: VoiceLabelRejection;
    connected?: readonly RecapVoiceParticipantSource[] | null;
    pass?: "running" | "done";
  }

  const {
    voices,
    quotes,
    loadClip,
    rejection = "none",
    connected = null,
    pass = "done",
  }: Props = $props();

  const zero = getContext<Record<string, unknown>>(ZERO_CONTEXT_KEY);
  const success = { type: "success" as const };

  setContext(ZERO_CONTEXT_KEY, {
    ...zero,
    mutateRaw: () => ({
      client: Promise.resolve(success),
      server: Promise.resolve(
        rejection === "none"
          ? success
          : { type: "error" as const, error: VOICE_LABEL_REJECTIONS[rejection] },
      ),
    }),
  });

  const connectedVoices = useRecapVoices(() => ({
    callId: VOICE_STORY_CALL_ID,
    teamId: VOICE_STORY_TEAM.teamId,
    teamSlug: VOICE_STORY_TEAM.teamSlug,
    transcriptVersion: 0,
    participants: connected ?? [],
    eligible: connected !== null,
    settled: pass === "done",
    loaded: connected !== null,
    loadClip,
  }));
</script>

<div class="mx-auto flex min-h-[32rem] w-full max-w-[46rem] flex-col px-4 py-8">
  {#if connected === null}
    <VoiceLabeling
      {voices}
      {quotes}
      callId={VOICE_STORY_CALL_ID}
      audience={{ kind: "circle", ...VOICE_STORY_TEAM }}
      {loadClip}
      onquote={() => undefined}
    />
  {:else if connectedVoices.section}
    <RecapVoices
      callId={VOICE_STORY_CALL_ID}
      transcriptVersion={0}
      section={connectedVoices.section}
      {loadClip}
    />
  {/if}
</div>
