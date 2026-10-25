<script module lang="ts">
  import type { OwnVoiceLoader } from "./ownVoice";

  export type VoiceResetStoryOutcome = "succeeds" | "fails";

  export type VoiceStatusStoryState = "samples" | "none" | "loading" | "failed";

  export const STORY_VOICE_SAMPLES = 14;

  const LOADERS: Record<VoiceStatusStoryState, OwnVoiceLoader> = {
    samples: () => Promise.resolve({ samples: STORY_VOICE_SAMPLES }),
    none: () => Promise.resolve({ samples: 0 }),
    loading: () => new Promise(() => undefined),
    failed: () => Promise.reject(new Error("The voice service is unavailable")),
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import VoiceRecognitionSetting from "./VoiceRecognitionSetting.svelte";

  interface Props {
    outcome?: VoiceResetStoryOutcome;
    voice?: VoiceStatusStoryState;
    theme?: StoryTheme;
  }

  const { outcome = "succeeds", voice = "samples", theme }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setStoryZero(
    () => ({ current: undefined, details: COMPLETE }),
    () =>
      outcome === "fails"
        ? Promise.reject(new Error("The sync connection dropped"))
        : Promise.resolve(),
  );
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme}>
    <div class="mx-auto w-full max-w-[704px] px-4 sm:px-10">
      <VoiceRecognitionSetting loadVoice={LOADERS[voice]} />
    </div>
  </PrimitiveStoryFrame>
  <Toaster />
</QueryClientProvider>
