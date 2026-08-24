import type { HistorySeed } from "./history.svelte";
import type { Lander } from "./lander";
import type { GetSingleQuery } from "./props";
import type { RowRun } from "./run.svelte";
import type { RowKey } from "./types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { untrack } from "svelte";

export interface TargetFlowOptions<TRow, TStartRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  getSingleQuery: () => GetSingleQuery<TRow>;
  permalinkID: () => string | null | undefined;
  initialSeed: HistorySeed<TStartRow> | null;
  lander: Lander;
  centerTargetOf: (index: number) => number | null;
  offsetTargetOf: (index: number, offset: number) => number | null;
}

export const UNVEIL_STABLE_FRAMES = 6;
export const TARGET_RESOLVE_TIMEOUT_MS = 10_000;

interface PendingTarget {
  kind: "permalink" | "restore";
  id: string;
  offset: number;
}

export class TargetFlow<TRow, TStartRow> {
  readonly #options: TargetFlowOptions<TRow, TStartRow>;
  #pending = $state<PendingTarget | null>(null);
  #missing = $state<string | null>(null);
  #targetKey = $state<RowKey | null>(null);
  #bracketOrigin = $state<RowKey | null>(null);
  #landingVeil = $state(false);

  constructor(options: TargetFlowOptions<TRow, TStartRow>) {
    this.#options = options;

    const initialPermalink = options.permalinkID();
    if (initialPermalink != null) {
      this.#pending = { kind: "permalink", id: initialPermalink, offset: 0 };
    } else if (options.initialSeed !== null) {
      this.#pending = {
        kind: "restore",
        id: String(options.initialSeed.anchorKey),
        offset: options.initialSeed.offsetWithinAnchor,
      };
    }

    let handledPermalink = initialPermalink ?? null;
    $effect(() => {
      const permalink = options.permalinkID() ?? null;
      if (permalink !== handledPermalink) {
        handledPermalink = permalink;
        this.#missing = null;
        if (permalink === null) {
          this.#targetKey = null;
          untrack(() => {
            if (this.#pending?.kind === "permalink") this.#pending = null;
          });
        } else {
          this.#pending = { kind: "permalink", id: permalink, offset: 0 };
        }
      }

      return () => options.lander.cancel();
    });

    const built = $derived.by(() => {
      const pending = this.#pending;
      if (pending === null) return null;

      return options.getSingleQuery()({ id: pending.id });
    });
    const query = useZeroQuery(
      () => (built === null || built.options?.enabled === false ? undefined : built.query),
      () => (built?.options?.ttl === undefined ? {} : { ttl: built.options.ttl }),
    );

    $effect(() => {
      const pending = this.#pending;
      if (pending === null || built === null) return;
      if (query.stale) return;
      if (query.details?.type === "error") {
        queueMicrotask(() => this.#resolveMissing(pending));
        return;
      }
      if (query.details?.type !== "complete") return;

      const row = (query.current ?? null) as TRow | null;
      queueMicrotask(() => {
        if (row === null) this.#resolveMissing(pending);
        else this.#place(row, pending);
      });
    });

    $effect(() => {
      const pending = this.#pending;
      if (pending === null) return;

      const timer = setTimeout(() => this.#resolveMissing(pending), TARGET_RESOLVE_TIMEOUT_MS);
      return () => clearTimeout(timer);
    });
  }

  get pending() {
    return this.#pending !== null;
  }

  get veiled() {
    return this.#pending !== null || this.#landingVeil;
  }

  get missing() {
    return this.#missing !== null;
  }

  get targetKey() {
    return this.#targetKey;
  }

  get bracketOriginKey() {
    return this.#bracketOrigin;
  }

  abandon() {
    if (this.#pending === null && !this.#landingVeil) return;

    this.#pending = null;
    this.#landingVeil = false;
    this.#options.lander.cancel();
  }

  #resolveMissing(pending: PendingTarget) {
    if (this.#pending !== pending) return;

    this.#pending = null;
    if (pending.kind === "permalink") this.#missing = pending.id;
  }

  #place(row: TRow, pending: PendingTarget) {
    if (this.#pending !== pending) return;

    const { run, keyOf, lander } = this.#options;
    const key = keyOf(row);
    if (!run.hasKey(key)) {
      run.reset([row]);
      this.#bracketOrigin = key;
    }
    if (pending.kind === "permalink") this.#targetKey = key;

    this.#landingVeil = true;
    this.#pending = null;
    const targetOf = () => {
      const index = run.indexOfKey(key);
      if (index === undefined) return null;

      return pending.kind === "permalink"
        ? this.#options.centerTargetOf(index)
        : this.#options.offsetTargetOf(index, pending.offset);
    };
    lander.land({
      target: targetOf,
      onStable: (stableFrames) => {
        if (stableFrames >= UNVEIL_STABLE_FRAMES) this.#landingVeil = false;
      },
      onDone: () => {
        this.#landingVeil = false;
      },
    });
  }
}
