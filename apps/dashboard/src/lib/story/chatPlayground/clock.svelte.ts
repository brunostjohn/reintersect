// i18n-ignore-file: storybook playground
export type PlaybackSpeed = "1x" | "4x" | "16x" | "instant";

export type ClockMode =
  | { readonly kind: "paused" }
  | { readonly kind: "playing"; readonly speed: PlaybackSpeed };

export interface ClockOptions {
  readonly startAt: string;
  readonly durationMs: number;
  readonly atMs?: number;
}

const TICK_MS = 100;

const RATES: Record<PlaybackSpeed, number> = {
  "1x": 1,
  "4x": 4,
  "16x": 16,
  instant: 600,
};

export class PlaybackClock {
  atMs = $state(0);
  mode = $state<ClockMode>({ kind: "paused" });
  originMs = $state(0);
  durationMs = $state(0);

  #timer: ReturnType<typeof setInterval> | null = null;

  constructor({ startAt, durationMs, atMs = 0 }: ClockOptions) {
    this.originMs = Date.parse(startAt);
    this.durationMs = durationMs;
    this.atMs = Math.min(atMs, durationMs);
  }

  get now() {
    return this.originMs + this.atMs;
  }

  get playing() {
    return this.mode.kind === "playing";
  }

  play = (speed: PlaybackSpeed) => {
    this.#stop();
    if (this.atMs >= this.durationMs) this.atMs = 0;

    this.mode = { kind: "playing", speed };
    this.#timer = setInterval(() => this.#tick(RATES[speed]), TICK_MS);
  };

  pause = () => {
    this.#stop();
    this.mode = { kind: "paused" };
  };

  seek = (atMs: number) => {
    this.atMs = Math.max(0, Math.min(atMs, this.durationMs));
  };

  reset = ({ startAt, durationMs, atMs = 0 }: ClockOptions) => {
    this.pause();
    this.originMs = Date.parse(startAt);
    this.durationMs = durationMs;
    this.atMs = Math.min(atMs, durationMs);
  };

  destroy = () => this.pause();

  #tick = (rate: number) => {
    const next = this.atMs + TICK_MS * rate;

    if (next < this.durationMs) {
      this.atMs = next;
      return;
    }

    this.atMs = this.durationMs;
    this.pause();
  };

  #stop = () => {
    if (this.#timer !== null) clearInterval(this.#timer);

    this.#timer = null;
  };
}
