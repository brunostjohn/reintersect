import type { PrefetchJob, PrefetchPriority, PrefetchRelease, PreloadHandle, Zero } from "./types";
import { Array, Option } from "effect";
import { evictionVictims, nextWave, strongestPriority } from "./queue";

export interface PrefetchLimits {
  readonly waveSize: number;
  readonly waveGapMs: number;
  readonly maxInFlight: number;
  readonly maxHeld: number;
  readonly releaseGraceMs: number;
  readonly inFlightTimeoutMs: number;
  readonly intentHoldMs: number;
}

export type PrefetchEvent =
  | { readonly kind: "wave"; readonly keys: ReadonlyArray<string> }
  | { readonly kind: "intent"; readonly key: string }
  | { readonly kind: "evict"; readonly key: string }
  | { readonly kind: "pause"; readonly reason: string; readonly ms: number }
  | { readonly kind: "rebind" }
  | { readonly kind: "open" };

export interface PrefetchSnapshot {
  readonly gated: boolean;
  readonly queued: Readonly<Record<PrefetchPriority, number>>;
  readonly held: number;
  readonly inFlight: number;
  readonly pausedMs: number;
}

export interface PrefetchSchedulerOptions {
  readonly limits: PrefetchLimits;
  readonly startupGate?: boolean;
  readonly log?: ((event: PrefetchEvent, snapshot: PrefetchSnapshot) => void) | undefined;
}

type Timer = ReturnType<typeof setTimeout>;

interface Entry {
  readonly key: string;
  readonly seq: number;
  readonly run: PrefetchJob["run"];
  readonly holds: ReadonlyMap<number, PrefetchPriority>;
  readonly priority: PrefetchPriority;
  readonly state: "queued" | "running" | "held";
  readonly handles: ReadonlyArray<PreloadHandle>;
  readonly grace: Timer | null;
}

interface IntentHold {
  readonly release: PrefetchRelease;
  readonly timer: Timer;
}

const NO_QUEUE: Readonly<Record<PrefetchPriority, number>> = {
  intent: 0,
  visible: 0,
  likely: 0,
  background: 0,
};

const releaseNothing: PrefetchRelease = () => {};

const cleanupAll = (handles: ReadonlyArray<PreloadHandle>) => {
  for (const { cleanup } of handles) cleanup();
};

const isQueued = ({ state }: Entry) => state === "queued";

export class PrefetchScheduler {
  readonly #limits: PrefetchLimits;
  readonly #startupGate: boolean;
  readonly #log: PrefetchSchedulerOptions["log"];
  readonly #entries = new Map<string, Entry>();
  readonly #inFlight = new Map<symbol, Timer>();
  readonly #intents = new Map<string, IntentHold>();
  readonly #retired = new WeakSet<Zero>();
  #zero: Zero | null = null;
  #counter = 0;
  #pumpTimer: Timer | null = null;
  #lastWaveAt = Number.NEGATIVE_INFINITY;
  #pausedUntil = 0;
  #gated: boolean;

  constructor({ limits, startupGate = false, log }: PrefetchSchedulerOptions) {
    this.#limits = limits;
    this.#startupGate = startupGate;
    this.#gated = startupGate;
    this.#log = log;
  }

  bind(zero: Zero) {
    const previous = this.#zero;
    if (previous === zero || this.#retired.has(zero)) return;

    this.#reset();
    this.#zero = zero;
    if (previous === null) return;

    this.#retired.add(previous);
    this.#emit({ kind: "rebind" });
  }

  unbind(zero: Zero) {
    if (this.#zero !== zero) return;

    this.#reset();
    this.#zero = null;
  }

  openStartupGate(zero: Zero) {
    if (this.#retired.has(zero)) return;

    this.bind(zero);
    if (!this.#gated) return;

    this.#gated = false;
    this.#emit({ kind: "open" });
    this.#schedulePump();
  }

  hold(zero: Zero, job: PrefetchJob) {
    if (this.#retired.has(zero)) return releaseNothing;

    this.bind(zero);
    this.#counter += 1;
    const id = this.#counter;
    const existing = this.#entries.get(job.key);

    if (existing === undefined) this.#add(job, id);
    else this.#join(existing, job.priority, id);

    return () => this.#release(job.key, id);
  }

  intent(zero: Zero, job: PrefetchJob) {
    if (this.#retired.has(zero)) return;

    const previous = this.#intents.get(job.key);
    const release = this.hold(zero, { ...job, priority: "intent" });
    const timer = setTimeout(() => this.#expireIntent(job.key, release), this.#limits.intentHoldMs);

    this.#intents.set(job.key, { release, timer });
    if (previous !== undefined) {
      clearTimeout(previous.timer);
      previous.release();
      return;
    }
    this.#emit({ kind: "intent", key: job.key });
  }

  markActive(ms: number, reason: string) {
    const now = Date.now();
    const until = now + ms;
    if (until <= this.#pausedUntil) return;

    const wasRunning = this.#pausedUntil <= now;
    this.#pausedUntil = until;
    if (wasRunning) this.#emit({ kind: "pause", reason, ms });
  }

  snapshot() {
    const entries = Array.fromIterable(this.#entries.values());

    return {
      gated: this.#gated,
      queued: Array.reduce(Array.filter(entries, isQueued), NO_QUEUE, (counts, { priority }) => ({
        ...counts,
        [priority]: counts[priority] + 1,
      })),
      held: entries.length,
      inFlight: this.#inFlight.size,
      pausedMs: Math.max(0, this.#pausedUntil - Date.now()),
    };
  }

  #add({ key, priority, run }: PrefetchJob, id: number) {
    this.#entries.set(key, {
      key,
      seq: id,
      run,
      holds: new Map([[id, priority]]),
      priority,
      state: "queued",
      handles: [],
      grace: null,
    });
    this.#evictOverflow();
    if (!this.#entries.has(key)) return;

    if (priority === "intent") this.#start(key);
    else this.#schedulePump();
  }

  #join(entry: Entry, priority: PrefetchPriority, id: number) {
    if (entry.grace !== null) clearTimeout(entry.grace);

    const holds = new Map(entry.holds).set(id, priority);
    const next = { ...entry, holds, priority: strongestPriority(holds.values()), grace: null };

    this.#entries.set(entry.key, next);
    if (next.state !== "queued") return;

    if (next.priority === "intent") this.#start(entry.key);
    else this.#schedulePump();
  }

  #release(key: string, id: number) {
    const entry = this.#entries.get(key);
    if (entry === undefined || !entry.holds.has(id)) return;

    const holds = new Map(entry.holds);
    holds.delete(id);

    if (holds.size > 0) {
      this.#entries.set(key, { ...entry, holds, priority: strongestPriority(holds.values()) });
      return;
    }
    if (entry.state === "queued") {
      this.#entries.delete(key);
      return;
    }

    const grace = setTimeout(() => this.#expire(key, entry.seq), this.#limits.releaseGraceMs);
    this.#entries.set(key, { ...entry, holds, grace });
  }

  #expire(key: string, seq: number) {
    const entry = this.#entries.get(key);
    if (entry === undefined || entry.seq !== seq || entry.holds.size > 0) return;

    this.#entries.delete(key);
    cleanupAll(entry.handles);
  }

  #expireIntent(key: string, release: PrefetchRelease) {
    if (this.#intents.get(key)?.release === release) this.#intents.delete(key);
    release();
  }

  #start(key: string) {
    const entry = this.#entries.get(key);
    const zero = this.#zero;
    if (entry === undefined || zero === null || entry.state !== "queued") return;
    if (zero.closed) {
      this.unbind(zero);
      return;
    }

    this.#entries.set(key, { ...entry, state: "running" });
    const handles = this.#run(entry, zero);
    const current = this.#entries.get(key);

    if (current?.seq !== entry.seq || this.#zero !== zero) {
      cleanupAll(handles);
      return;
    }
    this.#entries.set(key, { ...current, state: "held", handles });
    this.#track(handles);
  }

  #run(entry: Entry, zero: Zero) {
    try {
      return entry.run(zero);
    } catch (error) {
      if (this.#entries.get(entry.key)?.seq === entry.seq) this.#entries.delete(entry.key);
      throw error;
    }
  }

  #track(handles: ReadonlyArray<PreloadHandle>) {
    const pending = Array.filterMap(handles, ({ complete }) => Option.fromNullable(complete));
    if (!Array.isNonEmptyReadonlyArray(pending)) return;

    const token = Symbol("prefetch");
    const settle = () => this.#settle(token);

    this.#inFlight.set(token, setTimeout(settle, this.#limits.inFlightTimeoutMs));
    void Promise.all(pending).then(settle, settle);
  }

  #settle(token: symbol) {
    const timer = this.#inFlight.get(token);
    if (timer === undefined) return;

    clearTimeout(timer);
    this.#inFlight.delete(token);
    this.#schedulePump();
  }

  #schedulePump() {
    if (this.#pumpTimer !== null || this.#zero === null || this.#gated) return;
    if (!Array.some(Array.fromIterable(this.#entries.values()), isQueued)) return;

    const now = Date.now();
    const at = Math.max(now, this.#lastWaveAt + this.#limits.waveGapMs, this.#pausedUntil);

    this.#pumpTimer = setTimeout(() => this.#pump(), at - now);
  }

  #pump() {
    this.#pumpTimer = null;
    const now = Date.now();

    if (now < this.#pausedUntil) {
      this.#schedulePump();
      return;
    }

    const room = this.#limits.maxInFlight - this.#inFlight.size;
    const queued = Array.filter(Array.fromIterable(this.#entries.values()), isQueued);
    const wave = nextWave(queued, Math.min(this.#limits.waveSize, room));
    if (wave.length === 0) return;

    this.#lastWaveAt = now;
    this.#schedulePump();
    for (const { key } of wave) this.#start(key);
    this.#emit({ kind: "wave", keys: Array.map(wave, ({ key }) => key) });
  }

  #evictOverflow() {
    const overflow = this.#entries.size - this.#limits.maxHeld;
    if (overflow <= 0) return;

    const victims = evictionVictims(
      Array.map(Array.fromIterable(this.#entries.values()), (entry) => ({
        key: entry.key,
        priority: entry.priority,
        seq: entry.seq,
        held: entry.holds.size > 0,
        running: entry.state === "running",
      })),
      overflow,
    );

    for (const { key } of victims) this.#evict(key);
  }

  #evict(key: string) {
    const entry = this.#entries.get(key);
    if (entry === undefined) return;

    if (entry.grace !== null) clearTimeout(entry.grace);
    this.#entries.delete(key);
    cleanupAll(entry.handles);
    this.#emit({ kind: "evict", key });
  }

  #reset() {
    if (this.#pumpTimer !== null) clearTimeout(this.#pumpTimer);
    for (const timer of this.#inFlight.values()) clearTimeout(timer);
    for (const { timer } of this.#intents.values()) clearTimeout(timer);

    const entries = Array.fromIterable(this.#entries.values());

    this.#pumpTimer = null;
    this.#gated = this.#startupGate;
    this.#inFlight.clear();
    this.#intents.clear();
    this.#entries.clear();
    this.#lastWaveAt = Number.NEGATIVE_INFINITY;

    for (const entry of entries) {
      if (entry.grace !== null) clearTimeout(entry.grace);
      cleanupAll(entry.handles);
    }
  }

  #emit(event: PrefetchEvent) {
    this.#log?.(event, this.snapshot());
  }
}
