<script module lang="ts">
  import { STORY_MEMO_LONG, STORY_MEMO_THREE_VOICES } from "./voiceMemoStoryFixtures";
  import { voiceMemoView } from "./voiceMemoView";

  export type TranscriptSheetStoryState = "long" | "short" | "empty";

  const LINES = {
    long: voiceMemoView({ memo: STORY_MEMO_LONG, filedPostId: null }).lines,
    short: voiceMemoView({ memo: STORY_MEMO_THREE_VOICES, filedPostId: null }).lines,
    empty: [],
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import VoiceMemoTranscriptSheet from "./VoiceMemoTranscriptSheet.svelte";

  interface Props {
    scenario?: TranscriptSheetStoryState;
    currentMs?: number;
    theme?: StoryTheme;
  }

  const { scenario = "long", currentMs = 0, theme }: Props = $props();

  let open = $state(true);
  let playhead = $state(0);

  const durationMs = $derived(
    scenario === "long" ? STORY_MEMO_LONG.durationMs : STORY_MEMO_THREE_VOICES.durationMs,
  );
</script>

<PrimitiveStoryFrame {theme} width="main">
  <VoiceMemoTranscriptSheet
    {open}
    lines={LINES[scenario]}
    {durationMs}
    currentMs={playhead > 0 ? playhead : currentMs}
    onseek={(ms) => (playhead = ms)}
    onclose={() => (open = false)}
  />
</PrimitiveStoryFrame>
