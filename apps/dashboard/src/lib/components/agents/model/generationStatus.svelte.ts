import type { GenerationLifecycleFields } from "@reintersect/zero/mutations";
import type { CompactionRow } from "./compactionRow";
import { isGenerationActive, MANUAL_COMPACTION_STALE_MS } from "@reintersect/zero/mutations";
import { browser } from "$app/environment";
import { PENDING_COMPACTION_VISIBILITY_MAX_MS } from "./compactionRow";

const GENERATION_CLOCK_TICK_MS = 5000;

class GenerationClock {
  now = $state(Date.now());
  readonly tick: ReturnType<typeof setInterval> | undefined;

  constructor() {
    if (browser) {
      this.tick = setInterval(() => {
        this.now = Date.now();
      }, GENERATION_CLOCK_TICK_MS);
    }
  }
}

const clock = new GenerationClock();

import.meta.hot?.dispose(() => clearInterval(clock.tick));

export const isConversationGenerating = (conversation: GenerationLifecycleFields) =>
  isGenerationActive(conversation, clock.now);

export const isConversationPendingGeneration = (conversation: GenerationLifecycleFields) =>
  conversation.ongoingStreamId === null && isGenerationActive(conversation, clock.now);

export const isCompactionInFlight = (row: CompactionRow | null) =>
  row !== null &&
  row.manual &&
  row.state.status === "pending" &&
  clock.now - row.createdAt < MANUAL_COMPACTION_STALE_MS;

export const isCompactionPending = (row: CompactionRow | null) =>
  row !== null &&
  row.state.status === "pending" &&
  clock.now - row.createdAt < PENDING_COMPACTION_VISIBILITY_MAX_MS;
