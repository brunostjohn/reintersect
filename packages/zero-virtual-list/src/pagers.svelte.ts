import type { QueryErrorDetails } from "@reintersect/database/zero";
import type { GetPageQuery, InitialAnchor, ListDir, QueryResult } from "./props";
import type { RowRun, RunEdge } from "./run.svelte";
import type { RowKey } from "./types";
import { usePrefetch, useZeroQuery } from "@reintersect/zero-svelte";
import { untrack } from "svelte";
import { canonicalJson } from "./canonicalJson";
import { lookaheadPx } from "./lookahead";
import { dedupeAgainstRun, diffLiveWindow } from "./pageDiff";

export type PagerRole = "live" | "away" | "toward";

export type CoreDir = "forward" | "backward";

export const PUSH_IN_MAX_PX = 4;
export const LIVE_DEFER_RETRY_MS = 250;
export const LIVE_DEFER_FORCE_MS = 2000;
export const ERROR_LATCH_RETRY_MS = 5000;
export const DEFAULT_PAGE_SIZE = 50;

export const queryDir = (coreDir: CoreDir, listDir: ListDir): CoreDir => {
  if (coreDir === "forward") return listDir;

  return listDir === "forward" ? "backward" : "forward";
};

export interface PagersOptions<TRow, TStartRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  toStartRow: (row: TRow) => TStartRow;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  listDir: () => ListDir;
  initialAnchor: () => InitialAnchor | undefined;
  pageSize: () => number;
  getScrollElement: () => HTMLElement | null;
  distanceToEdgePx: (edge: RunEdge) => number | null;
  hiddenBeyond?: (edge: RunEdge) => number;
  viewportHeight: () => number;
  lookaheadViewports: () => number | undefined;
  pageContentPx: () => number;
  pageEstimatePx: () => number;
  isScrolling: () => boolean;
  anchoredMutate: (mutate: () => void) => void;
  tailMutate: (mutate: () => void) => void;
  targetPending: () => boolean;
  restoreID?: () => string | null;
  travelDirection: () => RunEdge | null;
  bracketOriginKey: () => RowKey | null;
  shouldHoldLiveRow?: (current: TRow | undefined, incoming: TRow) => boolean;
  mergeHeldLiveRow?: (current: TRow, incoming: TRow) => TRow;
}

interface PageArgs<TStartRow> {
  role: PagerRole;
  coreDir: CoreDir;
  dir: CoreDir;
  start: TStartRow | null;
  startKey: RowKey | null;
  limit: number;
}

const argsKeyOf = <TStartRow>(args: PageArgs<TStartRow> | null) =>
  args === null
    ? null
    : `${args.role}:${args.dir}:${args.limit}:${JSON.stringify(canonicalJson(args.start))}`;

interface HeldArm {
  armedKey: RowKey | null;
}

interface PendingStructuralWindow<TRow> {
  changedKeys: readonly RowKey[];
  limit: number;
  window: readonly TRow[];
}

interface ApplyEdgeOptions<TRow, TStartRow> {
  role: Exclude<PagerRole, "live">;
  edge: RunEdge;
  args: PageArgs<TStartRow>;
  window: readonly TRow[];
  rawLength: number;
  lingers: boolean;
}

export class Pagers<TRow, TStartRow> {
  readonly #options: PagersOptions<TRow, TStartRow>;
  readonly #entryEdge: RunEdge;
  readonly #errors: Array<() => QueryErrorDetails | undefined> = [];
  readonly #edgeLoading = new Map<RunEdge, () => boolean>();
  readonly #generations = new Map<PagerRole, number>();
  readonly #errorLatches = new Map<PagerRole, string>();
  readonly #latchTimers = new Set<ReturnType<typeof setTimeout>>();
  #latchTick = $state(0);
  #deferTick = $state(0);
  #reclaimTick = $state(0);
  #latchedError = $state<QueryErrorDetails | undefined>(undefined);
  #liveWindowKeys: ReadonlySet<RowKey> = new Set();
  #liveSettled: () => boolean = () => false;
  #pendingStructuralWindow = $state.raw<PendingStructuralWindow<TRow> | null>(null);
  #deferredSince: number | null = null;
  #deferHandle: ReturnType<typeof setTimeout> | null = null;

  constructor(options: PagersOptions<TRow, TStartRow>) {
    this.#options = options;
    this.#entryEdge = options.initialAnchor() === "end" ? "end" : "start";

    this.#mountLive();
    this.#mountEdge("away", this.#entryEdge === "start" ? "end" : "start");
    this.#mountEdge("toward", this.#entryEdge);

    $effect(() => {
      if (this.#pendingStructuralWindow === null || !this.#atHead()) return;

      const scheduled = { cancelled: false };
      queueMicrotask(() => {
        if (scheduled.cancelled) return;
        if (this.#pendingStructuralWindow === null || !this.#atHead()) return;

        this.applyPendingStructuralChanges();
      });
      return () => {
        scheduled.cancelled = true;
      };
    });

    $effect(() => () => {
      if (this.#deferHandle !== null) clearTimeout(this.#deferHandle);
      for (const timer of this.#latchTimers) clearTimeout(timer);
    });
  }

  get entryEdge() {
    return this.#entryEdge;
  }

  get error() {
    return (
      this.#errors.map((read) => read()).find((details) => details !== undefined) ??
      this.#latchedError
    );
  }

  get complete() {
    return this.#options.run.provenStart && this.#options.run.provenEnd;
  }

  get hasPendingStructuralChanges() {
    return this.#pendingStructuralWindow !== null;
  }

  get pendingStructuralKeys() {
    return this.#pendingStructuralWindow?.changedKeys ?? [];
  }

  applyPendingStructuralChanges() {
    const pending = this.#pendingStructuralWindow;
    if (pending === null) return;

    this.#pendingStructuralWindow = null;
    this.#seedFromWindow(pending.window, pending.limit);
  }

  edgeLoading(edge: RunEdge) {
    return this.#edgeLoading.get(edge)?.() ?? false;
  }

  reclaimRows() {
    this.#reclaimTick += 1;
  }

  #liveArgs(): PageArgs<TStartRow> {
    const listDir = this.#options.listDir();
    const entersAtStart = this.#entryEdge === "start";
    const dir = listDir === "backward" || !entersAtStart ? "backward" : "forward";
    return {
      role: "live",
      coreDir: this.#entryEdge === "start" ? "backward" : "forward",
      dir,
      start: null,
      startKey: null,
      limit: this.#options.pageSize(),
    };
  }

  #liveCoversHead() {
    return this.#liveArgs().dir === "forward";
  }

  #mountLive() {
    const args = $derived(this.#liveArgs());
    const query = this.#bindQuery(() => args);
    this.#liveSettled = () => !query.stale && query.details?.type === "complete";

    $effect(() => {
      void this.#deferTick;
      void this.#reclaimTick;
      const { run } = this.#options;
      void (this.#entryEdge === "start" ? run.provenStart : run.provenEnd);
      if (query.stale || query.details?.type !== "complete") return;

      this.#latchedError = undefined;

      const window = this.#normalize(query.current, this.#entryEdge === "end");
      this.#liveWindowKeys = new Set(window.map(this.#options.keyOf));
      void this.#options.targetPending();

      const { limit } = args;
      const scheduled = { cancelled: false };
      queueMicrotask(() => {
        if (!scheduled.cancelled) this.#applyLive(window, limit);
      });
      return () => {
        scheduled.cancelled = true;
      };
    });
  }

  #applyLive(window: readonly TRow[], limit: number) {
    const { run } = this.#options;
    if (this.#options.targetPending()) {
      const restoreID = this.#options.restoreID?.();
      if (
        run.length !== 0 ||
        restoreID == null ||
        !window.some((row) => String(this.#options.keyOf(row)) === restoreID)
      )
        return;
    }

    if (run.length === 0) {
      this.#clearDeferral();
      this.#pendingStructuralWindow = null;
      this.#seedFromWindow(window, limit);
      return;
    }

    const entryProven = this.#entryEdge === "start" ? run.provenStart : run.provenEnd;
    if (!entryProven) return;

    const diff = diffLiveWindow({
      window,
      runRows: run.rows,
      indexOfKey: (key) => run.indexOfKey(key),
      keyOf: this.#options.keyOf,
      edge: this.#entryEdge,
      short: window.length < limit,
    });
    const heldRows = this.#heldLiveRows(window);
    if (heldRows.length > 0 && this.#options.bracketOriginKey() === null && this.#awayFromHead()) {
      this.#holdStructuralChanges({
        changedKeys: heldRows.map(this.#options.keyOf),
        limit,
        nextRows: diff.kind === "splice" ? diff.rows : undefined,
        window,
      });
      return;
    }

    if (diff.kind === "absorb") {
      this.#clearDeferral();
      this.#pendingStructuralWindow = null;
      run.absorb(diff.updates);
      return;
    }

    if (this.#options.isScrolling() && !this.#deferExpired()) {
      this.#scheduleDeferredRetry();
      return;
    }

    this.#clearDeferral();
    this.#pendingStructuralWindow = null;
    if (diff.kind === "disjoint") {
      this.#seedFromWindow(window, limit);
      return;
    }

    if (this.#entryEdge === "end" && diff.rows.length < run.length) {
      this.#options.tailMutate(() => run.swap(diff.rows));
      return;
    }

    this.#applyReshape(this.#entryEdge, () => run.swap(diff.rows));
  }

  #seedFromWindow(window: readonly TRow[], limit: number) {
    const { run } = this.#options;
    run.seed(window, this.#entryEdge);
    if (window.length < limit) {
      run.proveStart();
      run.proveEnd();
    }
  }

  #heldLiveRows(window: readonly TRow[]) {
    const { run, shouldHoldLiveRow } = this.#options;
    if (shouldHoldLiveRow === undefined) return [];

    const placed = window.map((row) => {
      const index = run.indexOfKey(this.#options.keyOf(row));
      return { current: index === undefined ? undefined : run.rows[index], row };
    });
    const firstOverlap = placed.findIndex(({ current }) => current !== undefined);
    const lastOverlap = placed.reduce(
      (last, { current }, index) => (current === undefined ? last : index),
      -1,
    );
    const pendingKeys = new Set(this.#pendingStructuralWindow?.changedKeys);

    return placed.flatMap(({ current, row }, index) => {
      const key = this.#options.keyOf(row);
      const isEntryArrival =
        current === undefined &&
        (firstOverlap === -1 ||
          (this.#entryEdge === "start" ? index < firstOverlap : index > lastOverlap));
      const isLoadedUpdate = current !== undefined;
      const remainsPending = pendingKeys.has(key);
      const shouldHold =
        remainsPending || ((isEntryArrival || isLoadedUpdate) && shouldHoldLiveRow(current, row));
      return shouldHold ? [row] : [];
    });
  }

  #holdStructuralChanges({
    changedKeys,
    limit,
    nextRows,
    window,
  }: {
    changedKeys: readonly RowKey[];
    limit: number;
    nextRows: readonly TRow[] | undefined;
    window: readonly TRow[];
  }) {
    const { run } = this.#options;
    const updates = new Map<RowKey, TRow>();
    for (const row of window) {
      const key = this.#options.keyOf(row);
      const index = run.indexOfKey(key);
      const current = index === undefined ? undefined : run.rows[index];
      if (current === undefined) continue;

      updates.set(key, this.#options.mergeHeldLiveRow?.(current, row) ?? current);
    }

    if (nextRows !== undefined) {
      const nextKeys = new Set(nextRows.map(this.#options.keyOf));
      run.removeKeys(
        new Set(run.rows.map(this.#options.keyOf).filter((key) => !nextKeys.has(key))),
      );
    }

    this.#clearDeferral();
    run.absorb(updates);
    this.#pendingStructuralWindow = { changedKeys, window, limit };
  }

  #mountEdge(role: Exclude<PagerRole, "live">, edge: RunEdge) {
    const coreDir: CoreDir = edge === "end" ? "forward" : "backward";
    const lingers = $derived(role === "away" && edge === "end" && this.#liveCoversHead());
    const held = { armedKey: null as RowKey | null };
    const args = $derived.by((): PageArgs<TStartRow> | null => {
      void this.#latchTick;
      const { run } = this.#options;
      if (run.length === 0) return null;

      const proven = edge === "start" ? run.provenStart : run.provenEnd;
      if (proven && !lingers) {
        held.armedKey = null;
        return null;
      }

      const edgeRow = this.#armedEdgeRow(edge, proven, held);
      if (edgeRow === null) return null;

      const built = this.#buildArgs(role, coreDir, edgeRow);
      if (this.#errorLatches.get(role) === argsKeyOf(built)) return null;

      return built;
    });
    const neighbour = $derived.by((): PageArgs<TStartRow> | null => {
      if (args !== null) return null;

      const edgeRow = this.#neighbourEdgeRow(edge);
      return edgeRow === null ? null : this.#buildArgs(role, coreDir, edgeRow);
    });
    this.#bindPrefetch(() => neighbour);
    const query = this.#bindQuery(() => args);
    const pending = $state({ applies: 0 });

    this.#edgeLoading.set(edge, () => {
      const paused = this.#hiddenPageBeyond(edge);
      if (args === null && !paused) return false;

      const { run } = this.#options;
      const proven = edge === "start" ? run.provenStart : run.provenEnd;
      if (proven || !this.#atEdge(edge)) return false;
      if (paused) return true;

      return query.stale || query.details?.type !== "complete" || pending.applies > 0;
    });

    $effect(() => {
      const active = args;
      if (active === null) return;
      if (query.stale || query.details?.type !== "complete") return;

      const rawLength = Array.isArray(query.current) ? query.current.length : 0;
      const window = this.#normalize(query.current, active.coreDir === "backward");
      untrack(() => {
        pending.applies += 1;
      });
      const scheduled = { cancelled: false };
      queueMicrotask(() => {
        try {
          if (scheduled.cancelled) return;

          this.#applyEdge({ role, edge, args: active, window, rawLength, lingers });
        } finally {
          pending.applies -= 1;
        }
      });
      return () => {
        scheduled.cancelled = true;
      };
    });
  }

  #applyEdge({ role, edge, args, window, rawLength, lingers }: ApplyEdgeOptions<TRow, TStartRow>) {
    const { run } = this.#options;
    if (args.startKey === null || run.indexOfKey(args.startKey) === undefined) return;

    const proven = edge === "start" ? run.provenStart : run.provenEnd;
    if (proven && !lingers) return;

    this.#latchedError = undefined;
    const fresh = dedupeAgainstRun({
      rows: window,
      hasKey: (key) => run.hasKey(key),
      keyOf: this.#options.keyOf,
    });
    const short = rawLength < args.limit;
    const merged = role === "toward" && this.#overlapsLiveWindow(window);
    const proves = (short || merged) && !proven;
    if (fresh.length === 0 && !proves) return;

    const mutate = () => {
      if (edge === "start") {
        run.prepend(fresh);
        if (proves) run.proveStart();
        return;
      }

      run.append(fresh);
      if (proves) run.proveEnd();
    };

    if (edge === "start") {
      this.#options.anchoredMutate(mutate);
      return;
    }

    if (proves) {
      this.#options.tailMutate(mutate);
      return;
    }

    mutate();
  }

  #overlapsLiveWindow(window: readonly TRow[]) {
    return window.some((row) => this.#liveWindowKeys.has(this.#options.keyOf(row)));
  }

  #bindPrefetch(args: () => PageArgs<TStartRow> | null) {
    const built = $derived.by(() => {
      const active = args();
      if (active === null) return null;

      return this.#options.getPageQuery()({
        limit: active.limit,
        start: active.start,
        dir: active.dir,
      });
    });
    usePrefetch(() => ({
      queries: built === null || built.options?.enabled === false ? undefined : built.query,
      ...(built?.options?.ttl === undefined ? {} : { ttl: built.options.ttl }),
    }));
  }

  #bindQuery(args: () => PageArgs<TStartRow> | null) {
    const built = $derived.by((): QueryResult<TRow> | null => {
      const active = args();
      if (active === null) return null;

      return this.#options.getPageQuery()({
        limit: active.limit,
        start: active.start,
        dir: active.dir,
      });
    });
    const query = useZeroQuery(
      () => (built === null || built.options?.enabled === false ? undefined : built.query),
      () => (built?.options?.ttl === undefined ? {} : { ttl: built.options.ttl }),
    );

    let announcedKey: string | null = null;
    $effect(() => {
      const active = args();
      const key = argsKeyOf(active);
      if (active === null || key === null || key === announcedKey) return;

      announcedKey = key;
      this.#announce(active);
    });

    $effect(() => {
      const active = args();
      if (active === null) return;
      if (query.details?.type !== "error") return;

      const key = argsKeyOf(active);
      if (key !== null && this.#errorLatches.get(active.role) !== key) {
        this.#errorLatches.set(active.role, key);
        this.#latchedError = query.details as QueryErrorDetails;
        this.#latchTick += 1;
        const timer = setTimeout(() => {
          this.#latchTimers.delete(timer);
          if (this.#errorLatches.get(active.role) !== key) return;

          this.#errorLatches.delete(active.role);
          this.#latchTick += 1;
          query.refetch();
        }, ERROR_LATCH_RETRY_MS);
        this.#latchTimers.add(timer);
      }
    });
    this.#errors.push(() =>
      args() !== null && query.details?.type === "error"
        ? (query.details as QueryErrorDetails)
        : undefined,
    );

    return query;
  }

  #announce(args: PageArgs<TStartRow>) {
    const scroller = this.#options.getScrollElement();
    if (scroller === null) return;

    const generation = (this.#generations.get(args.role) ?? 0) + 1;
    this.#generations.set(args.role, generation);
    const { run } = this.#options;
    const growsEnd = args.role === "live" ? this.#entryEdge === "end" : args.coreDir === "forward";
    scroller.dispatchEvent(
      new CustomEvent("virt:page", {
        detail: {
          role: args.role,
          dir: args.dir,
          start: args.start,
          limit: args.limit,
          generation,
          targetFirstIndex: growsEnd ? run.length : 0,
        },
      }),
    );
  }

  #normalize(current: unknown, reverse: boolean): readonly TRow[] {
    const rows = Array.isArray(current) ? ([...current] as TRow[]) : [];
    return reverse ? rows.reverse() : rows;
  }

  #limitFor(startKey: RowKey, coreDir: CoreDir) {
    const pageSize = this.#options.pageSize();
    if (this.#options.bracketOriginKey() !== startKey) return pageSize;

    const dir = queryDir(coreDir, this.#options.listDir());
    const half = Math.floor(pageSize / 2);
    return dir === "backward" ? half + 1 : half;
  }

  #hiddenPageBeyond(edge: RunEdge) {
    return (this.#options.hiddenBeyond?.(edge) ?? 0) >= this.#options.pageSize();
  }

  #nearEdge(edge: RunEdge) {
    if (this.#hiddenPageBeyond(edge)) return false;

    const distance = this.#options.distanceToEdgePx(edge);
    if (distance === null) return false;

    return (
      distance <=
      lookaheadPx({
        viewportHeight: this.#options.viewportHeight(),
        viewports: this.#options.lookaheadViewports(),
        pageContentPx: this.#options.pageContentPx(),
        pageEstimatePx: this.#options.pageEstimatePx(),
        chasing: this.#options.travelDirection() === edge,
      })
    );
  }

  #buildArgs(role: PagerRole, coreDir: CoreDir, edgeRow: TRow): PageArgs<TStartRow> {
    const startKey = this.#options.keyOf(edgeRow);
    return {
      role,
      coreDir,
      dir: queryDir(coreDir, this.#options.listDir()),
      start: this.#options.toStartRow(edgeRow),
      startKey,
      limit: this.#limitFor(startKey, coreDir),
    };
  }

  #neighbourEdgeRow(edge: RunEdge): TRow | null {
    const { run } = this.#options;
    const proven = edge === "start" ? run.provenStart : run.provenEnd;
    if (proven || run.length === 0) return null;
    if (this.#options.targetPending()) return null;
    if (edge === this.#entryEdge && !this.#liveSettled()) return null;

    const direction = this.#options.travelDirection();
    if (direction !== null && direction !== edge) return null;

    return run.rows.at(edge === "end" ? -1 : 0) ?? null;
  }

  #armedEdgeRow(edge: RunEdge, proven: boolean, held: HeldArm): TRow | null {
    const edgeRow = this.#options.run.rows.at(edge === "end" ? -1 : 0);
    if (edgeRow === undefined) return null;

    const startKey = this.#options.keyOf(edgeRow);
    const holds = !proven && held.armedKey === startKey;
    const armed = holds || this.#nearEdge(edge);
    if (!armed) {
      held.armedKey = null;
      return null;
    }

    held.armedKey = proven ? null : startKey;
    return edgeRow;
  }

  #atEdge(edge: RunEdge) {
    const distance = this.#options.distanceToEdgePx(edge);
    return distance !== null && distance <= this.#options.viewportHeight();
  }

  #awayFromHead() {
    const distance = this.#options.distanceToEdgePx(this.#entryEdge);
    return distance !== null && distance > PUSH_IN_MAX_PX;
  }

  #atHead() {
    const distance = this.#options.distanceToEdgePx(this.#entryEdge);
    return distance !== null && distance <= PUSH_IN_MAX_PX;
  }

  #applyReshape(edge: RunEdge, mutate: () => void) {
    const scroller = this.#options.getScrollElement();
    const nearTop = scroller === null || scroller.scrollTop < PUSH_IN_MAX_PX;
    if (edge === "end" || nearTop) {
      mutate();
      return;
    }

    this.#options.anchoredMutate(mutate);
  }

  #deferExpired() {
    return this.#deferredSince !== null && Date.now() - this.#deferredSince >= LIVE_DEFER_FORCE_MS;
  }

  #scheduleDeferredRetry() {
    this.#deferredSince ??= Date.now();
    if (this.#deferHandle !== null) return;

    this.#deferHandle = setTimeout(() => {
      this.#deferHandle = null;
      this.#deferTick += 1;
    }, LIVE_DEFER_RETRY_MS);
  }

  #clearDeferral() {
    this.#deferredSince = null;
    if (this.#deferHandle !== null) {
      clearTimeout(this.#deferHandle);
      this.#deferHandle = null;
    }
  }
}
