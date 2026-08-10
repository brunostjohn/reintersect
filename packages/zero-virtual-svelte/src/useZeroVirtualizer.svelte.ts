import type { QueryErrorDetails } from "@reintersect/database/zero";
import type {
  ObserveElementOffset,
  ObserveElementRect,
  ResolvedScrollOptions,
  ResolveScrollElement,
  RowKey,
  VirtualizerSnapshot,
} from "@reintersect/zero-virtual/core";
import type { VirtualizerBindingOptions } from "./zero-types";
import {
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  observeWindowRect,
  resolveElementScrollElement,
  resolveWindowScrollElement,
  ZeroVirtualizer,
} from "@reintersect/zero-virtual/core";
import { watch } from "runed";
import { untrack } from "svelte";
import { ZeroVirtualizerRows } from "./useZeroVirtualizerRows.svelte";

export type ZeroVirtualizerOptions<TListContextParams, TRow, TStartRow> = VirtualizerBindingOptions<
  TListContextParams,
  TRow,
  TStartRow
>;

export interface ScrollVariant {
  readonly observeElementRect: ObserveElementRect;
  readonly observeElementOffset: ObserveElementOffset;
  readonly resolveScrollElement: ResolveScrollElement;
}

export const ELEMENT_SCROLL: ScrollVariant = {
  observeElementRect,
  observeElementOffset,
  resolveScrollElement: resolveElementScrollElement,
};

export const WINDOW_SCROLL: ScrollVariant = {
  observeElementRect: observeWindowRect,
  observeElementOffset: observeWindowOffset,
  resolveScrollElement: resolveWindowScrollElement,
};

export class ZeroVirtualizerStore<TListContextParams, TRow, TStartRow> {
  #core: ZeroVirtualizer<TListContextParams, TRow, TStartRow>;
  #variant: ScrollVariant;
  #subscribe: () => void;
  #rows: ZeroVirtualizerRows<TRow, TStartRow>;

  #snapshot: VirtualizerSnapshot<TRow>;
  #items: VirtualizerSnapshot<TRow>["items"];
  #spaceBefore: number;
  #spaceAfter: number;
  #rowAt: (index: number) => TRow | undefined;
  #complete: boolean;
  #rowsEmpty: boolean;
  #permalinkNotFound: boolean;
  #permalinkRow: TRow | undefined;
  #permalinkAnchorID: string | null;
  #estimatedTotal: number;
  #total: number | undefined;
  #settled: boolean;
  #atStart: boolean;
  #atEnd: boolean;
  #loadedRows: readonly TRow[];

  #getScrollElement: () => HTMLElement | null;
  #scrollElement: HTMLElement | null;
  #scrollOptions: ResolvedScrollOptions;

  constructor(
    options: () => ZeroVirtualizerOptions<TListContextParams, TRow, TStartRow>,
    variant: ScrollVariant = ELEMENT_SCROLL,
  ) {
    this.#variant = variant;

    const full = $derived.by(() => {
      const resolved = options();
      return {
        ...resolved,
        observeElementRect: resolved.observeElementRect ?? variant.observeElementRect,
        observeElementOffset: resolved.observeElementOffset ?? variant.observeElementOffset,
      };
    });

    this.#core = new ZeroVirtualizer(full, variant.resolveScrollElement);

    const notifies = $state({ count: 0 });
    this.#subscribe = () => {
      void notifies.count;
    };

    const queryInputs = $derived.by(() => {
      this.#subscribe();
      void full;
      return this.#core.getQueryInputs();
    });

    this.#rows = new ZeroVirtualizerRows<TRow, TStartRow>({
      inputs: () => queryInputs,
      getPageQuery: () => full.getPageQuery,
      getSingleQuery: () => full.getSingleQuery,
      toStartRow: () => full.toStartRow,
      listContext: () => full.listContextParams,
      getCursorPageQuery: () => full.getCursorPageQuery,
      getRowKey: () => full.getRowKey,
      onRowsInvalidated: (keys) => this.invalidateMeasuredHeights(keys),
    });

    const ingests = $state({ count: 0 });

    this.#snapshot = $derived.by(() => {
      this.#subscribe();
      void full;
      void this.#rows.snapshot;
      void ingests.count;
      return this.#core.getSnapshot();
    });

    this.#items = $derived(this.#snapshot.items);
    this.#spaceBefore = $derived(this.#snapshot.spaceBefore);
    this.#spaceAfter = $derived(this.#snapshot.spaceAfter);
    this.#rowAt = $derived(this.#snapshot.rowAt);
    this.#complete = $derived(this.#snapshot.complete);
    this.#rowsEmpty = $derived(this.#snapshot.rowsEmpty);
    this.#permalinkNotFound = $derived(this.#snapshot.permalinkNotFound);
    this.#permalinkRow = $derived(this.#rows.permalinkRow);
    this.#permalinkAnchorID = $derived.by(() => {
      const { anchor } = queryInputs;
      return anchor.kind === "permalink" ? String(anchor.id) : null;
    });
    this.#estimatedTotal = $derived(this.#snapshot.estimatedTotal);
    this.#total = $derived(this.#snapshot.total);
    this.#settled = $derived(this.#snapshot.settled);
    this.#atStart = $derived(this.#snapshot.atStart);
    this.#atEnd = $derived(this.#snapshot.atEnd);
    this.#loadedRows = $derived(
      this.#items.flatMap((item) => (item.row === undefined ? [] : [item.row])),
    );

    this.#getScrollElement = $derived(full.getScrollElement);
    this.#scrollElement = $derived(full.getScrollElement());
    const observeRect = $derived(full.observeElementRect);
    const observeOffset = $derived(full.observeElementOffset);
    this.#scrollOptions = $derived.by(() => ({
      getScrollElement: this.#getScrollElement,
      observeElementRect: observeRect,
      observeElementOffset: observeOffset,
    }));

    watch.pre(
      () => full,
      (staged) => {
        this.#core.setOptions(staged);
        ingests.count += 1;
      },
    );
    watch.pre(
      [() => this.#rows.snapshot, () => this.#rows.suppressedEmptyWindow],
      ([staged, suppressed]) => {
        if (suppressed !== null) {
          this.#core.setRows(suppressed);
          this.#core.reconcileRows();
        }
        this.#core.setRows(staged);
        this.#core.reconcileRows();
        ingests.count += 1;
      },
    );

    let notifyQueued = false;
    $effect.pre(() => {
      const unsubscribe = this.#core.subscribe(() => {
        if (notifyQueued) return;
        notifyQueued = true;
        queueMicrotask(() => {
          notifyQueued = false;
          notifies.count += 1;
        });
      });
      return unsubscribe;
    });

    $effect(() => {
      const element = this.#scrollElement;
      untrack(() => {
        this.#core.attach(element);
        this.#core.afterDOMUpdate();
      });
    });

    $effect(() => {
      this.#subscribe();
      void full;
      void this.#rows.snapshot;
      untrack(() => this.#core.afterDOMUpdate());
    });

    $effect(() => () => this.#core.detach());
  }

  rowAt(index: number) {
    return this.#rowAt(index);
  }

  invalidateMeasuredHeights(keys: Iterable<RowKey>) {
    this.#core.invalidateMeasuredHeights(keys);
  }

  get items() {
    return this.#items;
  }

  get spaceBefore() {
    return this.#spaceBefore;
  }

  get spaceAfter() {
    return this.#spaceAfter;
  }

  get complete() {
    return this.#complete;
  }

  get rowsEmpty() {
    return this.#rowsEmpty;
  }

  get permalinkNotFound() {
    return this.#permalinkNotFound;
  }

  get permalinkRow() {
    return this.#permalinkRow;
  }

  get permalinkAnchorID() {
    return this.#permalinkAnchorID;
  }

  get estimatedTotal() {
    return this.#estimatedTotal;
  }

  get total() {
    return this.#total;
  }

  get settled() {
    return this.#settled;
  }

  get atStart() {
    return this.#atStart;
  }

  get atEnd() {
    return this.#atEnd;
  }

  get loadedRows() {
    return this.#loadedRows;
  }

  get snapshot() {
    return this.#snapshot;
  }

  get error(): QueryErrorDetails | undefined {
    return this.#rows.error;
  }

  get options() {
    return this.#scrollOptions;
  }

  get scrollElement() {
    const element = this.#scrollElement;
    return element && this.#variant.resolveScrollElement(element);
  }

  get __baseVirtualizer() {
    return this.#core;
  }

  get __rows() {
    return this.#rows;
  }
}

export const useZeroVirtualizer = <TListContextParams, TRow, TStartRow>(
  options: () => ZeroVirtualizerOptions<TListContextParams, TRow, TStartRow>,
) => new ZeroVirtualizerStore<TListContextParams, TRow, TStartRow>(options, ELEMENT_SCROLL);

export const useZeroWindowVirtualizer = <TListContextParams, TRow, TStartRow>(
  options: () => ZeroVirtualizerOptions<TListContextParams, TRow, TStartRow>,
) => new ZeroVirtualizerStore<TListContextParams, TRow, TStartRow>(options, WINDOW_SCROLL);
