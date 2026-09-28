import type { FlowSpeed } from "./types";
import { Duration, Effect } from "effect";

const INSTANT_SCALE = 0.04;
const MIN_DELAY_MS = 16;
const LATENCY_FLOOR_MS = 300;
const LATENCY_SPREAD_MS = 600;
const JITTER_PRIME = 2_654_435_761;

export class Pace {
  speed = $state<FlowSpeed>("realistic");

  readonly #timers = new Set<ReturnType<typeof setTimeout>>();
  #ticks = 0;

  constructor(speed: FlowSpeed) {
    this.speed = speed;
  }

  scale = (ms: number) =>
    this.speed === "instant" ? Math.max(MIN_DELAY_MS, ms * INSTANT_SCALE) : ms;

  after = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      run();
    }, this.scale(ms));

    this.#timers.add(timer);
  };

  latencyMs = () => {
    this.#ticks += 1;

    const jitter = ((this.#ticks * JITTER_PRIME) % 1000) / 1000;

    return this.scale(LATENCY_FLOOR_MS + jitter * LATENCY_SPREAD_MS);
  };

  latency = () => Effect.suspend(() => Effect.sleep(Duration.millis(this.latencyMs())));

  clear = () => {
    for (const timer of this.#timers) clearTimeout(timer);

    this.#timers.clear();
  };
}
