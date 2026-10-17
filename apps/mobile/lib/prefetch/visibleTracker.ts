import type { JobHolder } from "./jobSet";
import type { PrefetchJob, PrefetchRelease, Zero } from "./types";
import { Array } from "effect";

type Timer = ReturnType<typeof setTimeout>;

export interface VisibleTrackerOptions {
  readonly holder: JobHolder;
  readonly restMs: number;
  readonly offscreenMs: number;
  readonly limit: number;
  readonly onScroll: () => void;
}

interface VisibleHold {
  readonly release: PrefetchRelease;
  readonly offscreen: Timer | null;
}

export class VisibleTracker {
  readonly #options: VisibleTrackerOptions;
  readonly #held = new Map<string, VisibleHold>();
  #visible: ReadonlyArray<PrefetchJob> = [];
  #zero: Zero | null = null;
  #rest: Timer | null = null;

  constructor(options: VisibleTrackerOptions) {
    this.#options = options;
  }

  update(zero: Zero, jobs: ReadonlyArray<PrefetchJob>) {
    if (this.#zero !== zero) this.dispose();
    if (this.#rest !== null) clearTimeout(this.#rest);

    this.#options.onScroll();
    this.#zero = zero;
    this.#visible = Array.take(jobs, this.#options.limit);
    this.#rest = setTimeout(() => this.#settle(), this.#options.restMs);
  }

  dispose() {
    if (this.#rest !== null) clearTimeout(this.#rest);

    const held = Array.fromIterable(this.#held.values());

    this.#rest = null;
    this.#zero = null;
    this.#visible = [];
    this.#held.clear();
    for (const { release, offscreen } of held) {
      if (offscreen !== null) clearTimeout(offscreen);
      release();
    }
  }

  #settle() {
    this.#rest = null;
    const zero = this.#zero;
    if (zero === null) return;

    const visibleKeys = new Set(Array.map(this.#visible, ({ key }) => key));

    for (const job of this.#visible) {
      const held = this.#held.get(job.key);
      if (held?.offscreen != null) clearTimeout(held.offscreen);

      this.#held.set(job.key, {
        release: held?.release ?? this.#options.holder.hold(zero, job),
        offscreen: null,
      });
    }

    for (const [key, held] of Array.fromIterable(this.#held)) {
      if (visibleKeys.has(key) || held.offscreen !== null) continue;

      this.#held.set(key, {
        ...held,
        offscreen: setTimeout(() => this.#drop(key), this.#options.offscreenMs),
      });
    }
  }

  #drop(key: string) {
    const held = this.#held.get(key);
    if (held === undefined) return;

    this.#held.delete(key);
    held.release();
  }
}
