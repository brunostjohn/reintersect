import type { VoiceRecorderControls, VoiceRecorderPhase } from "./types";

const STORY_LEVEL_PERIOD_MS = 180;

export class StoryVoiceRecorder implements VoiceRecorderControls {
  #phase = $state<VoiceRecorderPhase>("recording");
  #elapsedMs = $state(0);
  #closed = $state(false);

  constructor(phase: VoiceRecorderPhase, elapsedMs: number) {
    this.#phase = phase;
    this.#elapsedMs = elapsedMs;
  }

  get phase() {
    return this.#phase;
  }

  get elapsedMs() {
    return this.#elapsedMs;
  }

  get closed() {
    return this.#closed;
  }

  level = () =>
    this.#phase === "recording"
      ? 0.2 + 0.6 * Math.abs(Math.sin(performance.now() / STORY_LEVEL_PERIOD_MS))
      : 0;

  pause = () => {
    if (this.#phase === "recording") this.#phase = "paused";
  };

  resume = () => {
    if (this.#phase === "paused") this.#phase = "recording";
  };

  send = () => {
    this.#closed = true;
  };

  retry = () => {
    this.#phase = "recording";
  };

  cancel = () => {
    this.#closed = true;
  };
}
