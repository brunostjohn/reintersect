import type { PrefetchJob, PrefetchPriority, PrefetchRelease, Zero } from "./types";
import { Array } from "effect";

export interface JobHolder {
  readonly hold: (zero: Zero, job: PrefetchJob) => PrefetchRelease;
}

interface HeldJob {
  readonly priority: PrefetchPriority;
  readonly release: PrefetchRelease;
}

export class PrefetchJobSet {
  readonly #holder: JobHolder;
  readonly #held = new Map<string, HeldJob>();
  #zero: Zero | null = null;

  constructor(holder: JobHolder) {
    this.#holder = holder;
  }

  sync(zero: Zero, jobs: ReadonlyArray<PrefetchJob>) {
    if (this.#zero !== zero) this.releaseAll();
    this.#zero = zero;

    const wanted = new Map(Array.map(jobs, (job) => [job.key, job] as const));

    for (const [key, held] of Array.fromIterable(this.#held)) {
      if (wanted.has(key)) continue;

      this.#held.delete(key);
      held.release();
    }

    for (const job of wanted.values()) {
      const held = this.#held.get(job.key);
      if (held?.priority === job.priority) continue;

      this.#held.set(job.key, {
        priority: job.priority,
        release: this.#holder.hold(zero, job),
      });
      held?.release();
    }
  }

  releaseAll() {
    const held = Array.fromIterable(this.#held.values());

    this.#held.clear();
    this.#zero = null;
    for (const { release } of held) release();
  }
}
