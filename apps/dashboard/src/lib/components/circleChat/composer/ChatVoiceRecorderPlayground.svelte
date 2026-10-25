<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { VoiceRecorderPhase } from "./types";
  import { cn } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatVoiceRecorder from "./ChatVoiceRecorder.svelte";
  import {
    COMPOSER_ACTIONS_ROW_CLASS,
    COMPOSER_EDITOR_CLASS,
    COMPOSER_SECTION_CLASS,
    COMPOSER_SHELL_CLASS,
    COMPOSER_SURFACE_CLASS,
  } from "./composerSurface";
  import { StoryVoiceRecorder } from "./voiceRecorderStory.svelte";

  interface Props {
    scenario?: VoiceRecorderPhase;
    elapsedMs?: number;
    theme?: StoryTheme;
  }

  const { scenario = "recording", elapsedMs = 7000, theme }: Props = $props();

  // svelte-ignore state_referenced_locally
  const recorder = new StoryVoiceRecorder(scenario, elapsedMs);
</script>

<PrimitiveStoryFrame {theme} width="column">
  <div class="flex min-h-64 flex-col justify-end">
    <section class={COMPOSER_SECTION_CLASS} data-chat-composer="">
      <div class={cn(COMPOSER_SHELL_CLASS, COMPOSER_SURFACE_CLASS)}>
        <div class="relative">
          <div class="invisible" aria-hidden="true">
            <p class={cn(COMPOSER_EDITOR_CLASS, "text-sm")}>&nbsp;</p>
            <div class={COMPOSER_ACTIONS_ROW_CLASS}>
              <span class="size-8 max-md:size-9"></span>
            </div>
          </div>
          {#if !recorder.closed}
            <ChatVoiceRecorder
              strip={recorder}
              onsend={recorder.send}
              oncancel={recorder.cancel}
              class="absolute inset-0"
            />
          {/if}
        </div>
      </div>
    </section>
  </div>
</PrimitiveStoryFrame>
