import type {
  MaterializeOptions,
  QueryErrorDetails,
  QueryResultDetails,
  TTL,
} from "@reintersect/database/zero";
import type { RowKey, RowsQueryInputs, RowsSnapshot } from "@reintersect/zero-virtual/core";
import type { GetCursorPageQuery, GetPageQuery, GetSingleQuery, QueryResult } from "./zero-types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import {
  assembleRows,
  buildAfterQuery,
  buildMainQuery,
  buildSingleQuery,
  permalinkMissing,
} from "@reintersect/zero-virtual/core";

const slotOptions = (ttl: TTL | undefined): MaterializeOptions =>
  ttl === undefined ? {} : { ttl };

const slotQuery = <TReturn>(built: QueryResult<TReturn> | null) =>
  built === null || built.options?.enabled === false ? undefined : built.query;

const errorOf = (details: QueryResultDetails | undefined) =>
  details?.type === "error" ? (details as QueryErrorDetails) : undefined;

const atTopAnchor = <TStartRow>(anchor: RowsQueryInputs<TStartRow>["anchor"]) =>
  anchor.kind === "forward" && anchor.startRow == null;

const disturbedKeys = (previous: readonly RowKey[], next: readonly RowKey[]) => {
  const nextIndexByKey = new Map<RowKey, number>();
  for (const [index, key] of next.entries()) nextIndexByKey.set(key, index);

  const keys: RowKey[] = [];
  for (const [index, key] of previous.entries()) {
    const nextIndex = nextIndexByKey.get(key);
    if (
      nextIndex === undefined ||
      previous[index - 1] !== next[nextIndex - 1] ||
      previous[index + 1] !== next[nextIndex + 1]
    ) {
      keys.push(key);
    }
  }

  return keys;
};

export interface ZeroVirtualizerRowsOptions<TRow, TStartRow> {
  inputs: () => RowsQueryInputs<TStartRow>;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  getSingleQuery: () => GetSingleQuery<TRow>;
  toStartRow: () => (row: TRow) => TStartRow;
  listContext?: () => unknown;
  getCursorPageQuery?: () => GetCursorPageQuery<TStartRow> | undefined;
  getRowKey?: () => (row: TRow) => RowKey;
  onRowsInvalidated?: (keys: readonly RowKey[]) => void;
}

interface WindowLatch<TRow> {
  lastComplete: RowsSnapshot<TRow> | null;
  servedWhileLoading: RowsSnapshot<TRow> | null;
  rowByKey: Map<RowKey, TRow> | null;
  context: unknown;
}

interface StitchMemo<TRow> {
  structureRows: unknown;
  detailRows: unknown;
  anchor: unknown;
  pageSize: number;
  value: RowsSnapshot<TRow>;
}

export class ZeroVirtualizerRows<TRow, TStartRow> implements RowsSnapshot<TRow> {
  #snapshot: RowsSnapshot<TRow>;
  #suppressedEmpty: RowsSnapshot<TRow> | null;
  #error: QueryErrorDetails | undefined;

  constructor(options: ZeroVirtualizerRowsOptions<TRow, TStartRow>) {
    const raw = $derived(options.inputs());
    const pageSize = $derived(raw.pageSize);
    const anchor = $derived(raw.anchor);
    const settled = $derived(raw.settled);
    const inputs = $derived.by(() => ({ pageSize, anchor, settled }));

    const getPageQuery = $derived(options.getPageQuery());
    const getSingleQuery = $derived(options.getSingleQuery());
    const toStartRow = $derived(options.toStartRow());

    const q1 = $derived(buildSingleQuery(inputs, getSingleQuery));
    const singleTtl = $derived(q1?.options?.ttl);
    const singleOptions = $derived.by(() => slotOptions(singleTtl));
    const single = useZeroQuery(
      () => slotQuery(q1),
      () => singleOptions,
    );

    const singleRow = $derived(single.stale ? undefined : (single.current as TRow | undefined));
    const singleComplete = $derived(!single.stale && single.details?.type === "complete");
    const notFound = $derived(permalinkMissing(inputs, singleRow, singleComplete));
    const singleStart = $derived(singleRow === undefined ? null : toStartRow(singleRow));

    const q2 = $derived(buildMainQuery(inputs, getPageQuery, singleStart, notFound));
    const mainTtl = $derived(q2?.options?.ttl);
    const mainOptions = $derived.by(() => slotOptions(mainTtl));
    const main = useZeroQuery(
      () => slotQuery(q2),
      () => mainOptions,
    );

    const q3 = $derived(buildAfterQuery(inputs, getPageQuery, singleStart, notFound));
    const afterTtl = $derived(q3?.options?.ttl);
    const afterOptions = $derived.by(() => slotOptions(afterTtl));
    const after = useZeroQuery(
      () => slotQuery(q3),
      () => afterOptions,
    );

    const assembled = $derived.by(() =>
      assembleRows(inputs, {
        singleRow,
        singleComplete,
        mainRows: main.stale ? undefined : (main.current as unknown as TRow[] | undefined),
        mainComplete: !main.stale && main.details?.type === "complete",
        afterRows: after.stale ? undefined : (after.current as unknown as TRow[] | undefined),
        afterComplete: !after.stale && after.details?.type === "complete",
      }),
    );

    const getCursorPageQuery = $derived(options.getCursorPageQuery?.());
    const getRowKey = $derived(options.getRowKey?.());

    const q4 = $derived.by(() => {
      if (getCursorPageQuery === undefined || anchor.kind === "permalink") return null;
      return buildMainQuery(inputs, getCursorPageQuery, null, false);
    });
    const cursorTtl = $derived(q4?.options?.ttl);
    const cursorSlotOptions = $derived.by(() => slotOptions(cursorTtl));
    const cursorPage = useZeroQuery(
      () => slotQuery(q4),
      () => cursorSlotOptions,
    );

    const { onRowsInvalidated } = options;
    if (onRowsInvalidated !== undefined) {
      let cursorLedger: { query: unknown; keys: RowKey[] } | null = null;

      $effect.pre(() => {
        const keyOf = getRowKey;
        const query = q4;
        const cursorComplete = !cursorPage.stale && cursorPage.details?.type === "complete";
        const cursorRows = cursorComplete
          ? (cursorPage.current as unknown as TRow[] | undefined)
          : undefined;
        if (keyOf === undefined || query === null || cursorRows === undefined) {
          if (query === null) cursorLedger = null;
          return;
        }

        const keys = cursorRows.map((row) => keyOf(row));
        const previous = cursorLedger;
        cursorLedger = { query, keys };
        if (previous === null || previous.query !== query) return;

        const invalidated = disturbedKeys(previous.keys, keys);
        if (invalidated.length > 0) onRowsInvalidated(invalidated);
      });
    }

    const warmInputs = $derived.by(() => {
      const warmAnchor = raw.warmAnchor ?? null;
      if (warmAnchor === null || warmAnchor.kind === "permalink") return null;
      return { pageSize, anchor: warmAnchor, settled: false };
    });

    const q5 = $derived.by(() =>
      warmInputs === null ? null : buildMainQuery(warmInputs, getPageQuery, null, false),
    );
    const warmMainTtl = $derived(q5?.options?.ttl);
    const warmMainOptions = $derived.by(() => slotOptions(warmMainTtl));
    const _warmMain = useZeroQuery(
      () => slotQuery(q5),
      () => warmMainOptions,
    );

    const q6 = $derived.by(() => {
      if (warmInputs === null || getCursorPageQuery === undefined) return null;
      return buildMainQuery(warmInputs, getCursorPageQuery, null, false);
    });
    const warmCursorTtl = $derived(q6?.options?.ttl);
    const warmCursorOptions = $derived.by(() => slotOptions(warmCursorTtl));
    const _warmCursor = useZeroQuery(
      () => slotQuery(q6),
      () => warmCursorOptions,
    );

    let stitchMemo: StitchMemo<TRow> | null = null;

    const stitched = $derived.by(() => {
      const heavy = assembled;
      const keyOf = getRowKey;
      if (q4 === null || keyOf === undefined || heavy.complete) return heavy;

      const structureRows = cursorPage.stale
        ? undefined
        : (cursorPage.current as unknown as TRow[] | undefined);
      const detailRows = main.stale ? undefined : (main.current as unknown as TRow[] | undefined);
      if (
        stitchMemo !== null &&
        stitchMemo.structureRows === structureRows &&
        stitchMemo.detailRows === detailRows &&
        stitchMemo.anchor === anchor &&
        stitchMemo.pageSize === pageSize
      ) {
        return stitchMemo.value;
      }

      const structure = assembleRows(inputs, {
        singleRow: undefined,
        singleComplete: false,
        mainRows: structureRows,
        mainComplete: !cursorPage.stale && cursorPage.details?.type === "complete",
        afterRows: undefined,
        afterComplete: false,
      });
      if (!structure.complete || structure.rowsEmpty) return heavy;

      const detailByKey = new Map<RowKey, TRow>();
      for (const row of detailRows ?? []) detailByKey.set(keyOf(row), row);

      const detailAt = (key: RowKey) => detailByKey.get(key) ?? latch.rowByKey?.get(key);
      const cursorRowAt = structure.rowAt;
      const value: RowsSnapshot<TRow> = {
        ...structure,
        rowAt: (index: number) => {
          const cursor = cursorRowAt(index);
          return cursor === undefined ? undefined : detailAt(keyOf(cursor));
        },
        cursorAt: cursorRowAt,
        keyAt: (index: number) => {
          const cursor = cursorRowAt(index);
          return cursor === undefined ? undefined : keyOf(cursor);
        },
      };
      stitchMemo = { structureRows, detailRows, anchor, pageSize, value };

      return value;
    });

    const listContext = $derived(options.listContext?.() ?? null);

    const latch: WindowLatch<TRow> = {
      lastComplete: null,
      servedWhileLoading: null,
      rowByKey: null,
      context: null,
    };

    const harvestLatchRows = (snapshot: RowsSnapshot<TRow>) => {
      const keyOf = getRowKey;
      if (keyOf === undefined) return null;

      const rows = new Map<RowKey, TRow>();
      const end = snapshot.firstRowIndex + snapshot.rowsLength;
      for (let index = snapshot.firstRowIndex; index < end; index++) {
        const row = snapshot.rowAt(index);
        if (row !== undefined) rows.set(keyOf(row), row);
      }

      return rows;
    };

    this.#snapshot = $derived.by(() => {
      const fresh = stitched;
      const context = listContext;
      if (anchor.kind === "permalink") {
        latch.lastComplete = null;
        latch.servedWhileLoading = null;
        latch.rowByKey = null;
        latch.context = null;
        return fresh;
      }
      if (fresh.complete) {
        if (fresh.rowsEmpty) {
          if (atTopAnchor(anchor) || latch.lastComplete === null || latch.context !== context) {
            return fresh;
          }
          latch.servedWhileLoading ??= { ...latch.lastComplete, complete: false };
          return latch.servedWhileLoading;
        }
        if (latch.lastComplete !== fresh) {
          latch.lastComplete = fresh;
          latch.rowByKey = harvestLatchRows(fresh);
          latch.context = context;
          latch.servedWhileLoading = null;
        }
        return fresh;
      }
      if (latch.lastComplete === null || latch.context !== context) {
        if (latch.context !== context) latch.rowByKey = null;
        return fresh;
      }
      latch.servedWhileLoading ??= { ...latch.lastComplete, complete: false };
      return latch.servedWhileLoading;
    });

    this.#suppressedEmpty = $derived.by(() => {
      const fresh = stitched;
      const served = this.#snapshot;
      return served !== fresh && fresh.complete && fresh.rowsEmpty ? fresh : null;
    });

    this.#error = $derived(
      errorOf(single.details) ??
        errorOf(main.details) ??
        errorOf(after.details) ??
        errorOf(cursorPage.details),
    );
  }

  rowAt(index: number) {
    return this.#snapshot.rowAt(index);
  }

  get rowsLength() {
    return this.#snapshot.rowsLength;
  }

  get complete() {
    return this.#snapshot.complete;
  }

  get rowsEmpty() {
    return this.#snapshot.rowsEmpty;
  }

  get atStart() {
    return this.#snapshot.atStart;
  }

  get atEnd() {
    return this.#snapshot.atEnd;
  }

  get firstRowIndex() {
    return this.#snapshot.firstRowIndex;
  }

  get permalinkNotFound() {
    return this.#snapshot.permalinkNotFound;
  }

  get permalinkRow() {
    return this.#snapshot.permalinkRow;
  }

  get snapshot() {
    return this.#snapshot;
  }

  get suppressedEmptyWindow() {
    return this.#suppressedEmpty;
  }

  get error() {
    return this.#error;
  }
}

export const useZeroVirtualizerRows = <TRow, TStartRow>(
  options: ZeroVirtualizerRowsOptions<TRow, TStartRow>,
) => new ZeroVirtualizerRows<TRow, TStartRow>(options);
