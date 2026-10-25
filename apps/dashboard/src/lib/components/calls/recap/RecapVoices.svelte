<script lang="ts">
  import type { RecapVoicesSection, VoiceClipLoader } from "./types";
  import { openSegmentParam } from "./recapLinks";
  import VoiceLabeling from "./VoiceLabeling.svelte";
  import { loadVoiceClip } from "./voiceClip";

  interface Props {
    callId: string;
    transcriptVersion: number;
    section: RecapVoicesSection;
    loadClip?: VoiceClipLoader;
    picking?: boolean;
  }

  let {
    callId,
    transcriptVersion,
    section,
    loadClip = loadVoiceClip,
    picking = $bindable(false),
  }: Props = $props();
</script>

<VoiceLabeling
  bind:picking
  voices={section.voices}
  quotes={section.quotes}
  clips={section.clips}
  {callId}
  audience={section.audience}
  {loadClip}
  onquote={(seq) => void openSegmentParam(seq, transcriptVersion)}
/>
