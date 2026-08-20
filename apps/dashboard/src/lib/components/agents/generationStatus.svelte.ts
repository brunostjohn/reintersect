import type { GenerationLifecycleFields } from "@reintersect/zero/mutations";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { browser } from "$app/environment";

const GENERATION_CLOCK_TICK_MS = 5000;

class GenerationClock {
  now = $state(Date.now());

  constructor() {
    if (browser) {
      setInterval(() => {
        this.now = Date.now();
      }, GENERATION_CLOCK_TICK_MS);
    }
  }
}

const clock = new GenerationClock();

export const isConversationGenerating = (conversation: GenerationLifecycleFields) =>
  isGenerationActive(conversation, clock.now);

export const isConversationPendingGeneration = (conversation: GenerationLifecycleFields) =>
  conversation.ongoingStreamId === null && isGenerationActive(conversation, clock.now);
