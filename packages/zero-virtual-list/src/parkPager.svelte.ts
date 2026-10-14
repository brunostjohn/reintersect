import type { GetPageQuery, ListDir, QueryResult } from "./props";
import type { RowRun, RunEdge } from "./run.svelte";
import type { RowKey } from "./types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { canonicalJson } from "./canonicalJson";
import { diffParkWindow } from "./pageDiff";
import { type CoreDir, ERROR_LATCH_RETRY_MS, queryDir } from "./pagers.svelte";

export interface VisibleRange {
  startIndex: number;
  endIndex: number;
}

export interface ParkPagerOptions<TRow, TStartRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  toStartRow: (row: TRow) => TStartRow;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  listDir: () => ListDir;
  entryEdge: RunEdge;
  pageSize: () => number;
  calm: () => boolean;
  targetPending: () => boolean;
  visibleRange: () => VisibleRange | null;
  getScrollElement: () => HTMLElement | null;
  parkMutate: (mutate: () => void) => void;
}

interface ParkArgs<TStartRow> {
  dir: CoreDir;
  start: TStartRow | null;
  anchorKey: RowKey | null;
  limit: number;
  key: string;
}

interface HeldPark<TStartRow> {
  args: ParkArgs<TStartRow>;
}

export class ParkPager<TRow, TStartRow> {
  readonly #options: ParkPagerOptions<TRow, TStartRow>;
  readonly #latchTimers = new Set<ReturnType<typeof setTimeout>>();
  #latchTick = $state(0);
  #reclaimTick = $state(0);
  #errorLatch: string | null = null;
  #held: HeldPark<TStartRow> | null = null;
  #generation = 0;

  constructor(options: ParkPagerOptions<TRow, TStartRow>) {
    this.#options = options;

    const args = $derived.by((): ParkArgs<TStartRow> | null => {
      void this.#latchTick;
      const { run } = options;
      if (run.length === 0 || options.targetPending()) {
        this.#held = null;
        return null;
      }

      const range = options.visibleRange();
      if (range === null) return this.#held?.args ?? null;

      if (this.#viewportInLiveSlice(range)) {
        this.#held = null;
        return null;
      }

      return this.#resolveArgs(range);
    });
    const built = $derived.by((): QueryResult<TRow> | null => {
      if (args === null) return null;

      return options.getPageQuery()({ limit: args.limit, start: args.start, dir: args.dir });
    });
    const query = useZeroQuery(
      () => (built === null || built.options?.enabled === false ? undefined : built.query),
      () => (built?.options?.ttl === undefined ? {} : { ttl: built.options.ttl }),
    );

    let announcedKey: string | null = null;
    $effect(() => {
      const active = args;
      if (active === null || active.key === announcedKey) return;

      announcedKey = active.key;
      this.#announce(active);
    });

    $effect(() => {
      void this.#reclaimTick;
      const active = args;
      if (active === null) return;
      if (query.stale || query.details?.type !== "complete") return;
      if (!options.calm()) return;

      const rawLength = Array.isArray(query.current) ? query.current.length : 0;
      const window = Array.isArray(query.current) ? ([...query.current] as TRow[]) : [];
      queueMicrotask(() => this.#apply(active, window, rawLength));
    });

    $effect(() => {
      const active = args;
      if (active === null) return;
      if (query.details?.type !== "error") return;
      if (this.#errorLatch === active.key) return;

      this.#errorLatch = active.key;
      this.#latchTick += 1;
      const timer = setTimeout(() => {
        this.#latchTimers.delete(timer);
        if (this.#errorLatch !== active.key) return;

        this.#errorLatch = null;
        this.#latchTick += 1;
        query.refetch();
      }, ERROR_LATCH_RETRY_MS);
      this.#latchTimers.add(timer);
    });

    $effect(() => () => {
      for (const timer of this.#latchTimers) clearTimeout(timer);
    });
  }

  reclaimRows() {
    this.#reclaimTick += 1;
  }

  #viewportInLiveSlice(range: VisibleRange) {
    const { run, entryEdge } = this.#options;
    const limit = this.#options.pageSize();
    const entryProven = entryEdge === "start" ? run.provenStart : run.provenEnd;
    if (!entryProven) return false;
    if (entryEdge === "start") return range.endIndex < limit;

    return range.startIndex >= run.length - limit;
  }

  #sliceStartOf(args: ParkArgs<TStartRow>) {
    if (args.anchorKey === null) return 0;

    const anchorIndex = this.#options.run.indexOfKey(args.anchorKey);
    return anchorIndex === undefined ? null : anchorIndex + 1;
  }

  #heldCovers(range: VisibleRange) {
    const held = this.#held;
    if (held === null) return false;

    const sliceStart = this.#sliceStartOf(held.args);
    if (sliceStart === null) return false;

    return range.startIndex >= sliceStart && range.endIndex < sliceStart + held.args.limit;
  }

  #resolveArgs(range: VisibleRange): ParkArgs<TStartRow> | null {
    if (this.#heldCovers(range)) {
      const heldArgs = (this.#held as HeldPark<TStartRow>).args;
      if (this.#errorLatch !== heldArgs.key) return heldArgs;

      this.#held = null;
    }
    if (!this.#options.calm()) return this.#held?.args ?? null;

    const built = this.#buildArgs(range);
    if (built === null || this.#errorLatch === built.key) return null;

    this.#held = { args: built };
    return built;
  }

  #buildArgs(range: VisibleRange): ParkArgs<TStartRow> | null {
    const { run } = this.#options;
    const limit = this.#options.pageSize();
    const coveredStart = Math.max(0, range.startIndex - Math.floor(limit / 4));
    const dir = queryDir("forward", this.#options.listDir());
    if (coveredStart === 0 && run.provenStart) {
      return { dir, start: null, anchorKey: null, limit, key: this.#keyOf(dir, null, limit) };
    }

    const anchorRow = run.rows[coveredStart === 0 ? 0 : coveredStart - 1];
    if (anchorRow === undefined) return null;

    return {
      dir,
      start: this.#options.toStartRow(anchorRow),
      anchorKey: this.#options.keyOf(anchorRow),
      limit,
      key: this.#keyOf(dir, this.#options.toStartRow(anchorRow), limit),
    };
  }

  #keyOf(dir: CoreDir, start: TStartRow | null, limit: number) {
    return `park:${dir}:${limit}:${JSON.stringify(canonicalJson(start))}`;
  }

  #apply(active: ParkArgs<TStartRow>, window: readonly TRow[], rawLength: number) {
    const { run } = this.#options;
    if (this.#options.targetPending() || run.length === 0) return;

    const diff = diffParkWindow({
      window,
      runRows: run.rows,
      indexOfKey: (key) => run.indexOfKey(key),
      keyOf: this.#options.keyOf,
      anchorKey: active.anchorKey,
      short: rawLength < active.limit,
      provenEnd: run.provenEnd,
    });
    if (diff.kind === "noop") return;

    if (diff.kind === "absorb") {
      run.absorb(diff.updates);
      return;
    }

    this.#options.parkMutate(() => run.swap(diff.rows));
  }

  #announce(active: ParkArgs<TStartRow>) {
    const scroller = this.#options.getScrollElement();
    if (scroller === null) return;

    this.#generation += 1;
    scroller.dispatchEvent(
      new CustomEvent("virt:park", {
        detail: {
          dir: active.dir,
          start: active.start,
          anchorKey: active.anchorKey,
          limit: active.limit,
          generation: this.#generation,
        },
      }),
    );
  }
}
