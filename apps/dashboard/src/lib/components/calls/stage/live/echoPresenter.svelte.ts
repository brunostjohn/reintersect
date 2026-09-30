import type { CallEcho } from "$lib/components/calls/types";
import { Array } from "effect";
import { untrack } from "svelte";

export const ECHO_DWELL_MS = 8000;

export const ECHO_ACTION_DWELL_MS = 12_000;

export const ECHO_FADE_MS = 150;

export const ECHO_RELEASE_GRACE_MS = 2000;

type EchoTimer = ReturnType<typeof setTimeout>;

type EchoPhase = "idle" | "showing" | "held" | "leaving";

export interface EchoTimers {
  readonly set: (run: () => void, ms: number) => EchoTimer;
  readonly clear: (timer: EchoTimer) => void;
}

export interface EchoPresenterOptions {
  readonly echoes: () => readonly CallEcho[];
  readonly seeded?: () => ReadonlySet<string>;
  readonly timers?: EchoTimers;
}

const NONE_SEEDED: ReadonlySet<string> = new Set();

const GLOBAL_TIMERS: EchoTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (timer) => clearTimeout(timer),
};

export class EchoPresenter {
  #current = $state.raw<CallEcho | null>(null);
  #queue = $state.raw<readonly CallEcho[]>([]);
  #phase: EchoPhase = "idle";
  #timer: EchoTimer | null = null;
  #seen: ReadonlySet<string> | null = null;
  readonly #seeded: () => ReadonlySet<string>;
  readonly #timers: EchoTimers;

  constructor({
    echoes,
    seeded = () => NONE_SEEDED,
    timers = GLOBAL_TIMERS,
  }: EchoPresenterOptions) {
    this.#seeded = seeded;
    this.#timers = timers;

    $effect(() => {
      const next = echoes();

      untrack(() => this.#observe(next));
    });
    $effect(() => () => this.#cancel());
  }

  get current() {
    return this.#current;
  }

  get queuedCount() {
    return this.#queue.length;
  }

  hold = () => {
    if (this.#phase !== "showing") return;

    this.#cancel();
    this.#phase = "held";
  };

  release = () => {
    if (this.#phase !== "held") return;

    this.#phase = "showing";
    this.#schedule(ECHO_RELEASE_GRACE_MS, this.#leave);
  };

  #observe(echoes: readonly CallEcho[]) {
    const seen = this.#seen;
    const seeded = this.#seeded();
    const ids = Array.map(echoes, ({ id }) => id);

    this.#seen = new Set([...(seen ?? []), ...ids]);
    if (seen === null) return;

    const [echo, ...others] = Array.filter(echoes, ({ id }) => !(seen.has(id) || seeded.has(id)));

    if (echo === undefined || others.length > 0) return;

    this.#arrive(echo);
  }

  #arrive(echo: CallEcho) {
    if (this.#phase === "idle") this.#show(echo);
    else this.#queue = [...this.#queue, echo];
  }

  #show(echo: CallEcho) {
    this.#current = echo;
    this.#phase = "showing";
    this.#schedule(echo.action === null ? ECHO_DWELL_MS : ECHO_ACTION_DWELL_MS, this.#leave);
  }

  #leave = () => {
    this.#current = null;
    this.#phase = "leaving";
    this.#schedule(ECHO_FADE_MS, this.#advance);
  };

  #advance = () => {
    const [next, ...rest] = this.#queue;

    this.#phase = "idle";
    if (next === undefined) return;

    this.#queue = rest;
    this.#show(next);
  };

  #schedule(ms: number, run: () => void) {
    this.#cancel();
    this.#timer = this.#timers.set(() => {
      this.#timer = null;
      run();
    }, ms);
  }

  #cancel() {
    if (this.#timer !== null) this.#timers.clear(this.#timer);

    this.#timer = null;
  }
}
