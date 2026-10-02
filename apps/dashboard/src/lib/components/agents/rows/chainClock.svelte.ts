import type { TranscriptTiming } from "@reintersect/database/agentTranscript";
import { untrack } from "svelte";
import {
  getChainDurationMs,
  getChainTickDelayMs,
  withOpenStep,
} from "$lib/components/agents/messages/chainSummary";

interface ChainClockSources {
  running: boolean;
  timing: TranscriptTiming | undefined;
  startedAt: number | undefined;
  firstStepIndex: number;
  lastStepIndex: number;
  recordedMs: number | undefined;
}

class ChainClock {
  #nowMs = $state(Date.now());
  #latchedMs = $state(0);
  readonly #sources;
  readonly #timing;
  readonly #measuredMs;
  readonly #displayedMs;

  constructor(sources: () => ChainClockSources) {
    this.#sources = $derived(sources());
    this.#timing = $derived(
      this.#sources.running ? withOpenStep(this.#sources) : this.#sources.timing,
    );
    this.#measuredMs = $derived(
      Math.max(
        getChainDurationMs({
          ...this.#sources,
          timing: this.#timing,
          runningAtMs: this.#sources.running ? this.#nowMs : undefined,
        }) ?? 0,
        this.#sources.recordedMs ?? 0,
      ),
    );
    this.#displayedMs = $derived(Math.max(this.#latchedMs, this.#measuredMs));

    $effect(() => {
      if (!this.#sources.running) return;

      const scheduledFromMs = this.#nowMs;
      const delayMs = untrack(() =>
        getChainTickDelayMs({ ...this.#sources, timing: this.#timing, nowMs: scheduledFromMs }),
      );

      const timer = setTimeout(() => (this.#nowMs = Date.now()), delayMs);

      return () => clearTimeout(timer);
    });

    $effect(() => {
      if (this.#measuredMs > untrack(() => this.#latchedMs)) this.#latchedMs = this.#measuredMs;
    });
  }

  get nowMs() {
    return this.#nowMs;
  }

  get displayedMs() {
    return this.#displayedMs;
  }
}

export const useChainClock = (sources: () => ChainClockSources) => new ChainClock(sources);
