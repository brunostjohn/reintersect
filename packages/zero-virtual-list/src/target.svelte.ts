import type { HistorySeed } from "./history.svelte";
import type { Lander } from "./lander";
import type { ListDir, QueryResult } from "./props";
import type { NavigateTargetOptions, NavigationOptions, RowKey } from "./types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { untrack } from "svelte";

export interface TargetFlowOptions<TRow, TStartRow> extends NavigationOptions<TRow, TStartRow> {
  permalinkID: () => string | null | undefined;
  initialSeed: HistorySeed<TStartRow> | null;
  lander: Pick<Lander, "land" | "cancel">;
  centerTargetOf: (index: number) => number | null;
  offsetTargetOf: (index: number, offset: number) => number | null;
}

export const UNVEIL_STABLE_FRAMES = 6;
export const TARGET_RESOLVE_TIMEOUT_MS = 10_000;

type PendingTarget<TStartRow> =
  | { kind: "end" }
  | { kind: "row"; key: RowKey; id: string; start?: TStartRow; ensureVisible?: boolean }
  | { kind: "permalink" | "restore"; id: string; offset: number; start?: never; key?: never };

interface DestinationWindow<TRow, TStartRow> {
  pending: Exclude<PendingTarget<TStartRow>, { kind: "end" }>;
  backward: readonly TRow[];
  forward: readonly TRow[];
  row: TRow | null;
  limit: number;
}

export class TargetFlow<TRow, TStartRow> {
  readonly #options: TargetFlowOptions<TRow, TStartRow>;
  #pending = $state<PendingTarget<TStartRow> | null>(null);
  #failed = $state(false);
  #interaction = $state(0);
  #navigationKey = $state<RowKey | null>(null);
  #followingKey = $state<RowKey | null>(null);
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
        this.stopFollowing();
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

    const loadedRestoreRow = $derived(
      this.#pending?.kind === "restore"
        ? (options.run.rows.find((item) => String(options.keyOf(item)) === this.restoreID) ?? null)
        : null,
    );
    const singleBuilt = $derived.by(() => {
      const pending = this.#pending;
      return pending !== null &&
        pending.kind !== "end" &&
        pending.start === undefined &&
        loadedRestoreRow === null
        ? options.getSingleQuery()({ id: pending.id })
        : null;
    });
    const single = this.#bind(() => singleBuilt);
    const row = $derived(
      singleBuilt !== null && !single.stale && single.details?.type === "complete"
        ? ((single.current ?? null) as TRow | null)
        : null,
    );
    const singleMissing = $derived(
      singleBuilt !== null && !single.stale && single.details?.type === "complete" && row === null,
    );
    const loadedRouteRow = $derived(
      loadedRestoreRow ??
        (this.#pending?.kind !== "row" && row !== null && options.run.hasKey(options.keyOf(row))
          ? row
          : null),
    );
    const start = $derived.by(() => {
      if (this.#pending?.kind === "row" && this.#pending.start !== undefined)
        return this.#pending.start;
      return row === null ? null : options.toStartRow(row);
    });
    const limit = $derived(Math.max(2, Math.ceil(options.pageSize() / 2)));
    const page = (dir: ListDir) => {
      const built = $derived(
        this.#pending === null ||
          this.#pending.kind === "end" ||
          start === null ||
          loadedRouteRow !== null
          ? null
          : options.getPageQuery()({
              start,
              limit,
              dir,
              ...(this.#pending.start !== undefined && dir === "forward"
                ? { inclusive: true }
                : {}),
            }),
      );
      return this.#bind(() => built);
    };
    const before = page("backward");
    const after = page("forward");
    const endBuilt = $derived.by(() => {
      const pending = this.#pending;
      return pending?.kind === "end"
        ? options.getPageQuery()({
            start: null,
            limit: options.pageSize(),
            dir: options.listDir() === "forward" ? "backward" : "forward",
          })
        : null;
    });
    const end = this.#bind(() => endBuilt);
    $effect(() => {
      const pending = this.#pending;
      if (pending?.kind !== "end" || end.stale) return;
      if (end.details?.type === "error") {
        queueMicrotask(() => this.#fail(pending));
        return;
      }
      if (end.details?.type !== "complete") return;

      const rows = [...((end.current ?? []) as readonly TRow[])].reverse();
      const complete = rows.length < options.pageSize();
      queueMicrotask(() => {
        if (this.#pending !== pending) return;

        options.run.seed(rows, "end");
        if (complete) options.run.proveStart();
        this.#pending = null;
        options.landEnd();
      });
    });

    $effect(() => {
      const pending = this.#pending;
      if (pending === null || pending.kind === "end") return;
      if (pending.kind !== "row" && loadedRouteRow !== null) {
        const loaded = loadedRouteRow;
        queueMicrotask(() => this.#place(loaded, pending));
        return;
      }

      const queries = pending.start === undefined ? [single, before, after] : [before, after];
      const error = queries.some((query) => !query.stale && query.details?.type === "error");
      if (error || singleMissing) {
        queueMicrotask(() => this.#fail(pending));
        return;
      }
      if (
        start === null ||
        queries.some((query) => query.stale || query.details?.type !== "complete")
      )
        return;

      const backward = (before.current ?? []) as readonly TRow[];
      const forward = (after.current ?? []) as readonly TRow[];
      queueMicrotask(() => this.#installWindow({ pending, backward, forward, row, limit }));
    });

    $effect(() => {
      const pending = this.#pending;
      if (pending === null) return;

      const timer = setTimeout(() => this.#fail(pending), TARGET_RESOLVE_TIMEOUT_MS);
      return () => clearTimeout(timer);
    });
    $effect(() => {
      const element = options.getScrollElement();
      const cancel = (event: Event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('[contenteditable="true"], textarea')
        )
          return;
        if (
          event instanceof KeyboardEvent &&
          (!["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(
            event.key,
          ) ||
            (event.target instanceof Element &&
              event.target.closest('input, textarea, button, [contenteditable="true"]')))
        )
          return;
        if (event.type === "pointerdown" && event.target !== element) return;
        this.recordInteraction();
      };
      const gestures = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
      for (const gesture of gestures) element?.addEventListener(gesture, cancel, { passive: true });
      return () => {
        for (const gesture of gestures) element?.removeEventListener(gesture, cancel);
      };
    });
  }

  get restoreID() {
    return this.#pending?.kind === "restore" ? this.#pending.id : null;
  }

  get pending() {
    return this.#pending !== null && this.#pending.kind !== "row" && this.#pending.kind !== "end";
  }

  get veiled() {
    return (
      (this.#pending !== null && this.#pending.kind !== "row" && this.#pending.kind !== "end") ||
      this.#landingVeil
    );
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

  #resolveMissing(pending: PendingTarget<TStartRow>) {
    if (this.#pending !== pending) return;

    this.#pending = null;
    if (pending.kind === "permalink") this.#missing = pending.id;
  }

  #installWindow({ pending, backward, forward, row, limit }: DestinationWindow<TRow, TStartRow>) {
    if (this.#pending !== pending) return;
    const options = this.#options;
    const chronological = [...backward].reverse().concat(row === null ? [] : [row], forward);
    const rows = [...new Map(chronological.map((item) => [options.keyOf(item), item])).values()];
    const destination = rows.find((item) => String(options.keyOf(item)) === pending.id);
    if (destination === undefined) {
      this.#fail(pending);
      return;
    }
    const ascending = options.listDir() === "forward";
    options.run.reset(ascending ? rows : rows.reverse());
    if ((ascending ? backward : forward).length < limit) options.run.proveStart();
    if ((ascending ? forward : backward).length < limit) options.run.proveEnd();
    if (pending.kind === "row") {
      this.#pending = null;
      options.land(pending.key, { ensureVisible: pending.ensureVisible });
    } else {
      this.#bracketOrigin = pending.id;
      this.#place(destination, pending);
    }
  }

  #place(row: TRow, pending: Exclude<PendingTarget<TStartRow>, { kind: "end" } | { kind: "row" }>) {
    if (this.#pending !== pending) return;

    const { run, keyOf, lander } = this.#options;
    const key = keyOf(row);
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
  get navigationPending() {
    return this.#pending?.kind === "row" || this.#pending?.kind === "end";
  }
  get failed() {
    return this.#failed;
  }
  get interaction() {
    return this.#interaction;
  }
  get navigationKey() {
    return this.#navigationKey;
  }
  get followingKey() {
    return this.#followingKey;
  }
  follow(key: RowKey, start?: TStartRow) {
    this.#navigate({ key, start, ensureVisible: true, follow: true });
  }
  stopFollowing() {
    if (this.#followingKey === null) return;

    this.#followingKey = null;
    this.#navigationKey = null;
    this.cancel();
  }
  recordInteraction() {
    this.#followingKey = null;
    this.#navigationKey = null;
    this.#interaction += 1;
    if (!this.pending) this.cancel();
  }
  navigate(key: RowKey, start?: TStartRow) {
    this.#navigate({ key, start });
  }
  ensureVisible(key: RowKey, start?: TStartRow) {
    this.#navigate({ key, start, ensureVisible: true });
  }
  #navigate({ key, start, ensureVisible, follow }: NavigateTargetOptions<TStartRow>) {
    const smoothFollow = follow === true && this.#followingKey === null;
    if (follow) this.cancel();
    else this.recordInteraction();
    this.#followingKey = follow ? key : null;
    this.#navigationKey = key;
    this.abandon();
    this.#failed = false;
    if (this.#options.run.hasKey(key)) {
      this.#options.land(key, { ensureVisible, ...(follow ? { smoothFollow } : {}) });
      return;
    }
    this.#pending = {
      kind: "row",
      key,
      id: String(key),
      ensureVisible,
      ...(start === undefined ? {} : { start }),
    };
  }
  navigateToEnd() {
    this.recordInteraction();
    this.abandon();
    this.#failed = false;
    if (this.#options.run.provenEnd) {
      this.#options.landEnd();
      return;
    }
    this.#pending = { kind: "end" };
  }
  cancel() {
    this.#followingKey = null;
    this.abandon();
    this.#options.cancelLanding();
  }
  #fail(pending: PendingTarget<TStartRow>) {
    if (this.#pending !== pending) return;
    if (pending.kind === "row" || pending.kind === "end") {
      this.#failed = true;
      this.#navigationKey = null;
      this.#followingKey = null;
    }
    this.#resolveMissing(pending);
  }
  #bind<T>(built: () => QueryResult<T> | null) {
    return useZeroQuery(
      () => {
        if (this.#pending === null) return undefined;

        const value = built();
        return value === null || value.options?.enabled === false ? undefined : value.query;
      },
      () => ({ ttl: built()?.options?.ttl ?? "none" }),
    );
  }
}
