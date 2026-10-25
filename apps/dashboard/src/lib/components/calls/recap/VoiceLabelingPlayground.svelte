<script module lang="ts">
  export type VoiceLabelingStoryScenario =
    | "one"
    | "three"
    | "named"
    | "longNames"
    | "noQuotes"
    | "quotesFailed"
    | "connected";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { VoiceLabelRejection } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import type { RecapVoice, RecapVoiceQuotes } from "./types";
  import type { VoiceClipStoryState, VoiceSegmentsStoryState } from "./voiceLabelingStoryFixtures";
  import { useTimeout } from "@reintersect/ui";
  import { Duration } from "effect";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { candidateView } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import { VOICES_READY_CAP } from "./useRecapVoices.svelte";
  import VoiceLabelingScene from "./VoiceLabelingScene.svelte";
  import {
    storyClipLoader,
    VOICE_NAMED,
    VOICE_NAMED_LONG,
    VOICE_PROBABLY,
    VOICE_PROBABLY_LONG,
    VOICE_QUIET,
    VOICE_QUOTES,
    VOICE_UNNAMED,
    voiceParticipant,
    voiceSegmentsView,
  } from "./voiceLabelingStoryFixtures";

  interface Props {
    scenario?: VoiceLabelingStoryScenario;
    clip?: VoiceClipStoryState;
    segments?: VoiceSegmentsStoryState | "late";
    rejection?: VoiceLabelRejection;
    pass?: "running" | "done";
    theme?: StoryTheme;
  }

  const {
    scenario = "three",
    clip = "plays",
    segments = "ready",
    rejection = "none",
    pass = "done",
    theme,
  }: Props = $props();

  const VOICES: Record<VoiceLabelingStoryScenario, readonly RecapVoice[]> = {
    one: [VOICE_UNNAMED],
    three: [VOICE_UNNAMED, VOICE_PROBABLY, VOICE_QUIET],
    named: [VOICE_NAMED, VOICE_PROBABLY],
    longNames: [VOICE_NAMED_LONG, VOICE_PROBABLY_LONG, VOICE_QUIET],
    noQuotes: [VOICE_QUIET],
    quotesFailed: [VOICE_UNNAMED, VOICE_PROBABLY],
    connected: [],
  };

  const CONNECTED = [
    voiceParticipant(VOICE_UNNAMED, "unknown"),
    voiceParticipant(VOICE_PROBABLY, "auto"),
  ];

  const QUOTES_ARRIVE_AFTER = Duration.sum(VOICES_READY_CAP, Duration.seconds(1));

  const arrival = useTimeout(() => ({
    time: QUOTES_ARRIVE_AFTER,
    autoStart: segments === "late",
    execute: () => undefined,
  }));

  const quotes = $derived<RecapVoiceQuotes>(
    scenario === "quotesFailed" ? { kind: "error" } : { kind: "ready", byVoice: VOICE_QUOTES },
  );
  const segmentsNow = $derived.by((): VoiceSegmentsStoryState => {
    if (segments !== "late") return segments;

    return arrival.isActive ? "loading" : "ready";
  });

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "callRecap.voiceSegments") return voiceSegmentsView(segmentsNow);

    return candidateView(queryName) ?? { current: undefined, details: COMPLETE };
  };
</script>

<ChatStoryProvider {viewFor} {theme} width="main">
  <VoiceLabelingScene
    voices={VOICES[scenario]}
    {quotes}
    loadClip={storyClipLoader(clip)}
    {rejection}
    {pass}
    connected={scenario === "connected" ? CONNECTED : null}
  />
</ChatStoryProvider>
