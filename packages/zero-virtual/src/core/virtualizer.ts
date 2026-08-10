import { assert } from "#asserts";
import {
  findRow,
  firstRow,
  queryRows,
  rectInViewport,
  VROW_INDEX_ATTR,
  VROW_KEY_ATTR,
} from './dom.ts';
import type {RowsQueryInputs, RowsSnapshot} from './rows.ts';
import type {
  ObserveElementOffset,
  ObserveElementRect,
  ResolvedScrollOptions,
  ResolveScrollElement,
  ScrollRect,
  VirtualizerScrollOptions,
} from './scroll.ts';
import type {
  Anchor,
  AnchoringMode,
  RowKey,
  ScrollHistoryState,
  VirtualizerQueryOptions,
  VirtualRow,
} from './types.ts';

// Make sure this is even since we half it for scroll state loading
const MIN_PAGE_SIZE = 50;

const NUM_ROWS_FOR_LOADING_SKELETON = 1;
const LEDGER_PERSIST_LIMIT = 150;
const NEAR_EDGE_WINDOW_FRACTION = 0.3;

// Debounce for persisting scroll state via onScrollStateChange.
const PERSIST_DEBOUNCE_MS = 100;

const defaultKeyExtractor = (index: number): RowKey => index;

// Use manual anchoring wherever the browser doesn't implement CSS scroll
// anchoring - notably older versions of Safari. Feature detection, not UA
// sniffing; overridable via the `anchoring` option.
function detectNeedsManualAnchoring(): boolean {
  return typeof CSS === 'undefined' || !CSS.supports('overflow-anchor', 'auto');
}

const TOP_ANCHOR = Object.freeze({
  index: 0,
  kind: 'forward',
  startRow: undefined,
}) satisfies Anchor<unknown>;

const createPermalinkAnchor = (id: string) =>
  ({
    id,
    index: NUM_ROWS_FOR_LOADING_SKELETON,
    kind: 'permalink',
  }) as const;

// Whether two anchors select the same query window: same kind and index, and
// the same start cursor. The cursor — `startRow` for forward/backward
// (`undefined` for the top anchor), `id` for permalink — is compared by
// reference. The core deliberately does not compare rows by value: only the
// data layer knows a row's sort order (Zero has a comparator), and the cursor
// is the sort columns, not the row key — a key match with different sort
// values would be a *different* cursor, so a key/value guess could wrongly
// skip a real re-anchor. Reference equality is the safe conservative signal:
// unchanged query results hand back the same row object (so a genuine no-op —
// e.g. re-selecting the top anchor — is caught), and anything else re-anchors.
function anchorsEqual<TStartRow>(
  a: Anchor<TStartRow>,
  b: Anchor<TStartRow>,
): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind || a.index !== b.index) return false;
  if (a.kind === 'permalink') {
    return a.id === (b as {id: string}).id;
  }
  return a.startRow === (b as {startRow?: TStartRow}).startRow;
}

/**
 * Pairs the paging anchor with the list-context params (sort/filter) it was
 * created under, so the two can only change together. While they disagree with
 * the current options (`!isListContextCurrent` — e.g. right after a sort change
 * or browser back/forward), paging and count updates stand down: we never
 * query with an anchor from one context against the params of another.
 */
type QueryAnchor<TListContextParams, TStartRow> = {
  readonly anchor: Anchor<TStartRow>;
  readonly listContextParams: TListContextParams;
};

/**
 * The virtualizer's pagination state. Kept in a single object so multi-field
 * updates — e.g. relabeling the anchor index together with the estimated total
 * — stay atomic.
 */
type PagingState<TListContextParams, TStartRow> = {
  estimatedTotal: number;
  hasReachedStart: boolean;
  hasReachedEnd: boolean;
  queryAnchor: QueryAnchor<TListContextParams, TStartRow>;
};

function restoredPagingState<TListContextParams, TStartRow>(
  state: ScrollHistoryState<TStartRow>,
  listContextParams: TListContextParams,
): PagingState<TListContextParams, TStartRow> {
  return {
    estimatedTotal: state.estimatedTotal,
    hasReachedStart: state.hasReachedStart,
    hasReachedEnd: state.hasReachedEnd,
    queryAnchor: {anchor: state.anchor, listContextParams},
  };
}

function permalinkPagingState<TListContextParams, TStartRow>(
  id: string,
  listContextParams: TListContextParams,
): PagingState<TListContextParams, TStartRow> {
  return {
    estimatedTotal: NUM_ROWS_FOR_LOADING_SKELETON,
    hasReachedStart: false,
    hasReachedEnd: false,
    queryAnchor: {anchor: createPermalinkAnchor(id), listContextParams},
  };
}

/**
 * Framework-free options of {@linkcode ZeroVirtualizer}. The framework
 * wrappers add `getScrollElement` and the query functions on top — those
 * never reach the core: elements arrive via
 * {@linkcode ZeroVirtualizer.attach} and query results via
 * {@linkcode ZeroVirtualizer.setRows}.
 */
export type VirtualizerOptions<TListContextParams, TRow, TStartRow> = {
  estimateSize: (index: number) => number;
  overscan?: number | undefined;
  anchoring?: AnchoringMode | undefined;
  /**
   * Where the list starts when there is no restorable scroll state: at the
   * top (default) or pinned to the end — chat-style surfaces open on the
   * newest content and page older rows upward.
   */
  initialAnchor?: 'start' | 'end' | undefined;
  /**
   * Fraction of the loaded window remaining at an edge at which the next page
   * loads (default 0.3: paging triggers ~70% of the way through the window).
   */
  nearEdgeFraction?: number | undefined;
  getRowKey: (row: TRow) => RowKey;
  listContextParams: TListContextParams;
  count?: number | undefined;
  permalinkID?: string | null | undefined;
  settleTime?: number | undefined;
  /**
   * Floor for the query page size. The page size is derived from the viewport
   * (about three viewports' worth of rows at `estimateSize`), but never drops
   * below this floor. Defaults to 50 — sized for short rows; lower it for
   * tall rows (cards, comments) where 50 rows is many viewports of content.
   * Rounded up to an even number (paging halves pages around permalinks).
   */
  minPageSize?: number | undefined;
  /**
   * Synthesizes a pagination cursor for an arbitrary list index, enabling a
   * far jump (scrollbar drag, hard fling into unloaded territory) to
   * re-anchor in one page query instead of cascading one page per round
   * trip from the loaded window. The returned start row must sort at
   * approximately the given index and must never sort past the list's final
   * row — clamp the synthesized sort key to the known data range (an
   * overshoot loads an empty page, which the virtualizer recovers by
   * loading the page before the same cursor). Return `null` to decline;
   * the cascade recovery then runs unchanged. Only called when the jump
   * distance exceeds one page.
   */
  estimateStartRowAt?: ((index: number) => TStartRow | null | undefined) | undefined;
  /**
   * The inverse of {@linkcode estimateStartRowAt}: estimates a loaded row's
   * absolute list index. Enables a permalink window — whose labels are
   * anchor-relative with no known absolute position — to re-base into
   * estimated absolute space once it has settled, so a supplied `count` can
   * size the scrollbar to the real list instead of the loaded window. The
   * estimate only places the scrollbar; edge discovery re-bases exactly.
   * Return `null` to decline (the window then re-bases at the start edge as
   * before).
   */
  estimateRowIndex?: ((row: TRow) => number | null | undefined) | undefined;
  /**
   * Narrows a loaded row to the pagination cursor stored on anchors. Without
   * it anchors carry whole rows (relations included), which inflates every
   * anchor comparison, `JSON.stringify` persist key, and the persisted
   * Navigation history entry.
   */
  toStartRow?: ((row: TRow) => TStartRow) | undefined;
  /**
   * Persisted scroll/paging state to restore (e.g. on back/forward). Compared
   * by reference: pass a **referentially stable** value that changes identity
   * only when its content changes — otherwise restore re-applies every commit
   * and paging can't settle. The `useHistoryScrollState` / `createHistoryScrollState`
   * helpers guarantee this (they memoize by serialized content); a custom
   * persistence layer must memoize the same way.
   */
  scrollState?: ScrollHistoryState<TStartRow> | null | undefined;
  onScrollStateChange?:
    | ((state: ScrollHistoryState<TStartRow>) => void)
    | undefined;
  onSettled?: (() => void) | undefined;
  /**
   * The scroll observers, TanStack Virtual style. Required here; the
   * framework bindings make them optional and default them per entry-point
   * variant (element vs window).
   */
  observeElementRect: ObserveElementRect;
  observeElementOffset: ObserveElementOffset;
};

/** What {@linkcode ZeroVirtualizer.getSnapshot} returns — see the react hook's
 * result docs for field semantics. Cached: identity changes only when content
 * actually changed. */
export type VirtualizerSnapshot<TRow> = {
  items: ReadonlyArray<VirtualRow<TRow>>;
  /**
   * Pixel extent of the unloaded rows above (`spaceBefore`) and below
   * (`spaceAfter`) the loaded window. Render each as a spacer element
   * (`<div style={{height: spaceBefore}} />`) inside the content wrapper, so
   * scroll anchoring keeps the viewport stable as paging changes the space.
   */
  spaceBefore: number;
  spaceAfter: number;
  rowAt: (index: number) => TRow | undefined;
  complete: boolean;
  rowsEmpty: boolean;
  permalinkNotFound: boolean;
  estimatedTotal: number;
  total: number | undefined;
  settled: boolean;
  /**
   * Whether the loaded window's first/last row is the list's true first/last
   * row. Lets consumers distinguish a genuine list boundary from a window
   * edge whose neighbour merely isn't loaded.
   */
  atStart: boolean;
  atEnd: boolean;
};

/**
 * The full options the framework bindings accept: the core options plus the
 * scroll wiring ({@linkcode VirtualizerScrollOptions}, which also makes the
 * observers optional — the bindings default them per entry-point variant)
 * and the query functions ({@linkcode VirtualizerQueryOptions}, whose query
 * types are opaque to the core — the bindings instantiate them with their
 * data layer's query type).
 */
export type VirtualizerBindingOptions<
  TListContextParams,
  TRow,
  TStartRow,
  TPageQuery,
  TPageOptions,
  TSingleQuery,
  TSingleOptions,
> = Omit<
  VirtualizerOptions<TListContextParams, TRow, TStartRow>,
  'observeElementRect' | 'observeElementOffset'
> &
  VirtualizerScrollOptions &
  VirtualizerQueryOptions<
    TRow,
    TStartRow,
    TPageQuery,
    TPageOptions,
    TSingleQuery,
    TSingleOptions
  >;

/**
 * What the framework bindings return: the snapshot plus, TanStack-style, the
 * resolved scroll wiring (`options`) and the current scrolling element
 * (`scrollElement` — `null` until the container is mounted).
 */
export type VirtualizerResult<TRow> = VirtualizerSnapshot<TRow> & {
  readonly options: ResolvedScrollOptions;
  readonly scrollElement: HTMLElement | null;
};

/**
 * Builds the binding result from a snapshot and the resolved scroll wiring.
 * `scrollElement` is a live getter — it resolves at read time, so it is
 * already correct in the effect that mounts the container — and it stays
 * current for any holder of the result object.
 */
export function virtualizerResult<TRow>(
  snapshot: VirtualizerSnapshot<TRow>,
  options: ResolvedScrollOptions,
  resolveScrollElement: ResolveScrollElement,
): VirtualizerResult<TRow> {
  return {
    ...snapshot,
    options,
    get scrollElement() {
      const el = options.getScrollElement();
      return el && resolveScrollElement(el);
    },
  };
}

const EMPTY_ROWS: RowsSnapshot<unknown> = {
  rowAt: () => undefined,
  rowsLength: 0,
  complete: false,
  rowsEmpty: true,
  atStart: false,
  atEnd: false,
  firstRowIndex: 0,
  permalinkNotFound: false,
  permalinkRow: undefined,
};

/**
 * The framework-agnostic virtualizer: bidirectional paging over Zero queries
 * with scroll anchoring (native `overflow-anchor` where supported, a
 * momentum-safe manual equivalent elsewhere).
 *
 * Lifecycle contract with framework wrappers (TanStack-Virtual-style):
 * - Construct once per component lifetime (the constructor is pure — no DOM,
 *   listeners, or timers — so speculative construction is safe).
 * - `setOptions()` on every render/reactive update and `setRows()` whenever
 *   query results change. Both are silent data ingestion: they never notify
 *   and never touch the DOM (they may be called mid-render).
 * - `attach()` + `afterDOMUpdate()` after the framework committed row DOM,
 *   before paint (React: layout effect; Solid: effect). All state transitions
 *   and DOM work flush here or from scroll/touch/timer events.
 * - Rendering state comes from `getSnapshot()` (cached identity); re-render
 *   signals from `subscribe()`.
 *
 * @experimental The core API is public but unstable; the `./react` and
 * `./solid` entry points are the stable surfaces.
 */
export class ZeroVirtualizer<TListContextParams, TRow, TStartRow> {
  readonly #resolveScrollElement: ResolveScrollElement;
  #options: VirtualizerOptions<TListContextParams, TRow, TStartRow>;
  #rows: RowsSnapshot<TRow> = EMPTY_ROWS as RowsSnapshot<TRow>;

  // ---- paging state ---------------------------------------------------------
  #paging: PagingState<TListContextParams, TStartRow>;
  // Assigned from #minPageSize() in the constructor (field initializers run
  // before #options is set); grows monotonically in #updatePageSize.
  #pageSize: number;
  #warmAnchor: Anchor<TStartRow> | null = null;
  #settled = false;

  // ---- change propagation ---------------------------------------------------
  readonly #listeners = new Set<() => void>();
  // Bumped by every mutation that can affect the snapshot or query inputs.
  #version = 0;
  // Version at the last snapshot build (cache key).
  #snapshotVersion = -1;
  #snapshot: VirtualizerSnapshot<TRow> | null = null;
  #itemsCache: {
    key: readonly [
      (index: number) => TRow | undefined,
      number,
      number,
      (row: TRow) => RowKey,
    ];
    items: VirtualRow<TRow>[];
  } | null = null;

  // ---- scroll / anchoring machine (all imperative) --------------------------
  #el: HTMLElement | null = null;
  #scrollElement: HTMLElement | null = null;
  #scrollRect: ScrollRect = {width: 0, height: 0};
  #unsubscribeRect: (() => void) | null = null;
  #unsubscribeOffset: (() => void) | null = null;
  #unsubscribeScrollEnd: (() => void) | null = null;
  #prevOverflowAnchor = '';
  #detachTouch: (() => void) | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #observedItems: ReadonlyArray<VirtualRow<TRow>> | null = null;
  #programmaticScroll = false;
  #expectedScrollOffset: number | null = null;
  #anchorKey: RowKey | null = null;
  // Whether the reference row intersected the viewport when the anchor was
  // (re-)based. Native mode only compensates against a reference the user
  // could actually see: correcting estimate drift against an offscreen pin
  // yanks a parked scroll position without stabilizing anything visible.
  #anchorVisible = false;
  // Whether the viewport sat at the very bottom when the anchor was based.
  // There the end owns the position — stick-to-bottom re-pins growth in the
  // same pre-paint pass — and top-row compensation would fight it: its
  // programmatic write reads as a user scroll to the stick's measure,
  // unsticking a viewport whose user never left the bottom.
  #anchorAtBottom = false;
  #anchorViewportTop = 0;
  #permalinkRebased = false;
  #ledgerSeeded = false;
  #lastNonEmptyRows: RowsSnapshot<TRow> | null = null;
  #rowHeights = new Map<string, number>();
  #bankedBefore = new Map<string, {px: number; label: number}>();
  #bankedAfter = new Map<string, {px: number; label: number}>();
  #bankedBeforePx = 0;
  #bankedAfterPx = 0;
  // The reference row's top position in content (document) coordinates, in
  // the settled (hold-free) frame. Content above the row changing size moves
  // it off this target; the measured delta is what compensation folds back
  // into scrollTop (or the held margin) so the viewport stays visually stable
  // (matching native `overflow-anchor`). Content coordinates, not
  // viewport-relative: scrolling must not read as content movement (see
  // #anchorOffsetOf).
  #anchorOffset = 0;
  // True from a list reset (context change / restore / permalink) until the new
  // data has loaded, so we don't adopt or pin a stale reference row.
  #anchorSuppressed = false;
  // Whether the in-flight scroll was initiated by touch. Only then do we take
  // the momentum-safe margin-hold path — wheel / trackpad / programmatic
  // scrolls can safely write scrollTop.
  #touchScroll = false;
  #fingerDown = false;
  // Whether any (non-programmatic) scrolling happened during the current touch
  // gesture: a plain tap must end the gesture at touchend itself, because no
  // scrolling means no `scrollend` will ever fire for it.
  #gestureScrolled = false;
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  #persistTimer: ReturnType<typeof setTimeout> | undefined;
  // The live anchoring state.
  readonly #anchorState = {isScrolling: false, pendingJump: 0};
  // The element currently carrying the held margin (see #holdTarget).
  #holdEl: HTMLElement | null = null;

  // Set to a permalink id when navigation targets a row that is NOT currently
  // visible, meaning we should scroll it to the top once it loads. Stays null
  // when a permalink points at an already-visible row (clicking a row never
  // scrolls it).
  #pendingPermalinkScroll: RowKey | null;
  #pendingEndScroll: boolean;
  #pagingCooldown = false;
  #lastScrollAt = 0;
  #lastScrollOffset = 0;
  #scrollVelocity = 0;

  // Restore/reset change tracking (the old effect's dependency semantics).
  #appliedScrollState: ScrollHistoryState<TStartRow> | null = null;
  #appliedPermalinkID: string | null | undefined;
  // effectiveScrollState cache, keyed by the identities of its two inputs.
  #effScrollStateKey: readonly [unknown, unknown] | null = null;
  #effScrollState: ScrollHistoryState<TStartRow> | null = null;
  // Persist-scheduling change detection.
  #lastPersistKey = '';
  // Settle-timer reset on list-context change (the old effect's dep).
  #lastSettleContext: TListContextParams;
  // One-shot guard for the identity-churn warning below.
  #warnedListContextChurn = false;

  constructor(
    options: VirtualizerOptions<TListContextParams, TRow, TStartRow>,
    resolveScrollElement: ResolveScrollElement = el => el,
  ) {
    this.#resolveScrollElement = resolveScrollElement;
    this.#options = options;
    this.#pageSize = this.#minPageSize();
    // Initialize paging directly from the restorable state so the first
    // render already queries the right window (this also survives React
    // Strict Mode's double construction — the constructor is pure).
    const eff = this.#effectiveScrollState();
    const {permalinkID, listContextParams} = options;
    if (eff) this.#seedLedger(eff);
    this.#paging = eff
      ? restoredPagingState(eff, listContextParams)
      : permalinkID
        ? permalinkPagingState(permalinkID, listContextParams)
        : this.#initialPagingState();
    this.#pendingEndScroll =
      options.initialAnchor === 'end' && !eff && !permalinkID;
    this.#pendingPermalinkScroll = permalinkID && !eff ? permalinkID : null;
    this.#appliedPermalinkID = permalinkID;
    this.#permalinkRebased = false;
    this.#lastSettleContext = listContextParams;
  }

  // ---- wrapper-facing surface ------------------------------------------------

  /** Silent options ingestion — safe to call during render. */
  setOptions(
    options: VirtualizerOptions<TListContextParams, TRow, TStartRow>,
  ): void {
    const prev = this.#options;
    this.#options = options;
    // The snapshot cache is keyed on #version, so invalidate it when an
    // option it derives from changed: `count` feeds `total`/`estimatedTotal`/
    // `rowsEmpty`, `estimateSize` the space estimates, `getRowKey` the item
    // keys. Still silent (no notify) — the caller is mid-render and reads
    // the rebuilt snapshot in the same pass.
    if (
      prev.count !== options.count ||
      prev.estimateSize !== options.estimateSize ||
      prev.getRowKey !== options.getRowKey
    ) {
      this.#version++;
    }
  }

  /** Silent rows ingestion — safe to call during render. */
  setRows(rows: RowsSnapshot<TRow>): void {
    if (rows !== this.#rows) {
      this.#reconcileLedger(this.#rows, rows);
      this.#rows = rows;
      this.#version++;
    }
  }

  /**
   * Drop cached measurements for rows whose content changed out-of-window
   * (the wrapper's cursor diff): banked pixels fall back to the estimate
   * until the row is visited and re-measured.
   */
  invalidateMeasuredHeights(keys: Iterable<RowKey>): void {
    let changed = false;
    for (const raw of keys) {
      const key = String(raw);
      this.#rowHeights.delete(key);
      changed = this.#unbank(key) || changed;
    }
    if (changed) {
      this.#version++;
      this.#notify();
    }
  }

  /**
   * Re-anchor away from a dead end before the ingested rows render: a
   * mid-list page that came back complete-and-empty (labels outran the real
   * data — a teleport overshoot or a count that drifted past the final row)
   * re-anchors to the page before the same cursor; an empty backward page
   * re-anchors to the top. Optional for wrappers whose render is committed
   * before effects run (React/Solid get the same recovery from
   * afterDOMUpdate); a wrapper that can flush state changes before its
   * template reads (Svelte) calls this right after setRows so the empty
   * window never reaches the DOM and scroll position survives.
   */
  reconcileRows(): void {
    this.#withNotify(() => this.#recoverEmptyPage());
  }

  /**
   * The inputs the framework wrapper must feed into its Zero query binding
   * (results come back via {@linkcode setRows}).
   */
  getQueryInputs(): RowsQueryInputs<TStartRow> {
    return {
      pageSize: this.#pageSize,
      anchor: this.#effectiveAnchor(),
      settled: this.#settled,
      warmAnchor: this.#warmAnchor,
    };
  }

  /** Re-render signal for wrappers; returns an unsubscribe fn. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** The current render state. Cached — identity changes only with content. */
  getSnapshot(): VirtualizerSnapshot<TRow> {
    if (this.#snapshot !== null && this.#snapshotVersion === this.#version) {
      return this.#snapshot;
    }
    this.#snapshot = this.#buildSnapshot();
    this.#snapshotVersion = this.#version;
    return this.#snapshot;
  }

  /**
   * Wire (or re-wire, if the element changed) the scroll container. Idempotent
   * per element; call every commit alongside {@linkcode afterDOMUpdate}.
   */
  attach(el: HTMLElement | null): void {
    if (el === this.#el) return;
    this.#detachEl();
    this.#el = el;
    if (!el) return;

    // Toggle native scroll anchoring to match the resolved mode: off (so it
    // can't fight our compensation) in manual mode, on in native mode. Set on
    // the scroll element; the rows live inside a padded content wrapper, and
    // native anchoring picks a real row inside it — wrapper padding changes
    // move the row, which is exactly what the browser compensates for.
    const scroller = this.#resolveScrollElement(el);
    this.#scrollElement = scroller;
    this.#prevOverflowAnchor = scroller.style.overflowAnchor;
    scroller.style.overflowAnchor = this.#manual() ? 'none' : 'auto';

    const instance = {scrollElement: scroller};
    this.#unsubscribeRect =
      this.#options.observeElementRect(instance, rect => {
        this.#scrollRect = rect;
        this.#withNotify(() => this.#evaluate());
      }) ?? null;
    this.#unsubscribeOffset =
      this.#options.observeElementOffset(instance, this.#onScrollOffset) ??
      null;
    this.#unsubscribeScrollEnd = this.#listenScrollEnd(scroller);
    // Touch events bubble, so the scroll element hears every touch inside it.
    // The touch/scrollend machinery only drives manual mode.
    if (this.#manual()) {
      const t = scroller;
      t.addEventListener('touchstart', this.#onTouchStart, {passive: true});
      t.addEventListener('touchend', this.#onTouchEnd, {passive: true});
      t.addEventListener('touchcancel', this.#onTouchEnd, {passive: true});
      this.#detachTouch = () => {
        t.removeEventListener('touchstart', this.#onTouchStart);
        t.removeEventListener('touchend', this.#onTouchEnd);
        t.removeEventListener('touchcancel', this.#onTouchEnd);
      };
    }
    // Wrapped so a settled → false flip on re-attach reaches listeners (same
    // reasoning as in #onScrollOffset).
    this.#withNotify(() => this.#resetSettleTimer());
  }

  /** Remove all listeners/observers/timers. State survives (Strict Mode). */
  detach(): void {
    this.#detachEl();
  }

  #detachEl(): void {
    const el = this.#el;
    if (!el) return;
    this.#unsubscribeRect?.();
    this.#unsubscribeRect = null;
    this.#unsubscribeOffset?.();
    this.#unsubscribeOffset = null;
    this.#unsubscribeScrollEnd?.();
    this.#unsubscribeScrollEnd = null;
    this.#detachTouch?.();
    this.#detachTouch = null;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
    this.#observedItems = null;
    clearTimeout(this.#settleTimer);
    clearTimeout(this.#persistTimer);
    this.#scrollElement?.style.setProperty(
      'overflow-anchor',
      this.#prevOverflowAnchor,
    );
    this.#scrollElement = null;
    this.#scrollRect = {width: 0, height: 0};
    this.#el = null;
  }

  /**
   * Run after the framework committed row DOM, before paint. Hosts every
   * rows/options-driven state transition and all layout-reading DOM work (the
   * old React effect chain, in commit order). Notifies at the end if anything
   * observable changed.
   */
  afterDOMUpdate(): void {
    this.#withNotify(() => this.#afterDOMUpdate());
  }

  #initialPagingState(): PagingState<TListContextParams, TStartRow> {
    const {listContextParams} = this.#options;
    return this.#options.initialAnchor === 'end'
      ? endPagingState(this.#options.count, listContextParams)
      : {
          estimatedTotal: NUM_ROWS_FOR_LOADING_SKELETON,
          hasReachedStart: false,
          hasReachedEnd: false,
          queryAnchor: {
            anchor: TOP_ANCHOR as Anchor<TStartRow>,
            listContextParams,
          },
        };
  }

  // A resolved-and-missing permalink must not strand the surface on an empty
  // list: fall back to the surface's normal initial anchor so the list loads,
  // while the rows' permalinkNotFound flag (latched by the shell) keeps the
  // "target is gone" notice visible.
  #fallbackFromMissingPermalink(): void {
    const anchor = this.#paging.queryAnchor.anchor;
    if (anchor.kind !== 'permalink' || !this.#rows.permalinkNotFound) return;
    this.#pendingPermalinkScroll = null;
    this.#setPaging(this.#initialPagingState());
    if (this.#options.initialAnchor === 'end') {
      this.#pendingEndScroll = true;
    }
  }

  #afterDOMUpdate(): void {
    // The settle clock restarts when the list context changes (new sort /
    // filter = a fresh, un-settled list).
    if (this.#options.listContextParams !== this.#lastSettleContext) {
      this.#lastSettleContext = this.#options.listContextParams;
      this.#resetSettleTimer();
    }

    // -- layout-effect phase (order preserved from the React hook) --
    this.#captureRowHeights();
    this.#measureAndCompensate();
    this.#reobserveRows();
    this.#restoreOrReset();
    this.#retryPendingPermalinkScroll();
    this.#retryPendingEndScroll();

    // -- passive-effect phase --
    this.#liftAnchorSuppression();
    this.#fallbackFromMissingPermalink();
    this.#updatePageSize();
    this.#applyReachedLatches();
    this.#bumpEstimatedTotal();
    this.#recoverEmptyPage();
    this.#relabelAnchor();
    this.#evaluatePaging();
    this.#schedulePersistIfChanged();
  }

  // ---- derived values --------------------------------------------------------

  #manual(): boolean {
    const anchoring = this.#options.anchoring ?? 'auto';
    return (
      anchoring === 'manual' ||
      (anchoring === 'auto' && detectNeedsManualAnchoring())
    );
  }

  // Only restore from scrollState if its listContextParams matches the current
  // context. JSON compare (state may come from serialized storage where object
  // identity is not preserved), cached by input identities so it isn't
  // re-stringified per call.
  #effectiveScrollState(): ScrollHistoryState<TStartRow> | null {
    const {scrollState, listContextParams} = this.#options;
    const key = [scrollState, listContextParams] as const;
    if (
      this.#effScrollStateKey &&
      this.#effScrollStateKey[0] === key[0] &&
      this.#effScrollStateKey[1] === key[1]
    ) {
      return this.#effScrollState;
    }
    let eff: ScrollHistoryState<TStartRow> | null = null;
    if (scrollState) {
      eff =
        JSON.stringify(scrollState.listContextParams) ===
        JSON.stringify(listContextParams)
          ? scrollState
          : null;
    }
    this.#effScrollStateKey = key;
    this.#effScrollState = eff;
    return eff;
  }

  #isListContextCurrent(): boolean {
    return (
      this.#paging.queryAnchor.listContextParams ===
      this.#options.listContextParams
    );
  }

  // The anchor the queries should use *right now*: the paging anchor while it
  // belongs to the current context; otherwise (first render after a context
  // change) fall back so the very first query already targets the new context.
  #effectiveAnchor(): Anchor<TStartRow> {
    if (this.#isListContextCurrent()) {
      return this.#paging.queryAnchor.anchor;
    }
    const {permalinkID} = this.#options;
    return permalinkID
      ? createPermalinkAnchor(permalinkID)
      : (TOP_ANCHOR as Anchor<TStartRow>);
  }

  #rowEstimate(): number {
    return Math.max(1, this.#options.estimateSize(0));
  }

  // An external `count` is authoritative for absolute index space, but a
  // permalink window lives in anchor-relative labels with no relation to the
  // row's true position — applying `count` there sizes the spacers against a
  // coordinate space the window is not in (and every live count change
  // teleports the window through the atEnd relabel). Ignore it until the
  // window re-bases into absolute space — exactly at an edge, or estimated
  // via #rebasePermalinkToEstimatedIndex.
  #effectiveEstimatedTotal(): number {
    const {count} = this.#options;
    const rows = this.#rows;
    const permalink = this.#paging.queryAnchor.anchor.kind === 'permalink';
    const newEstimatedTotal = rows.firstRowIndex + rows.rowsLength;
    const raw =
      (permalink && !this.#permalinkRebased ? undefined : count) ??
      (rows.atEnd && rows.atStart && rows.complete
        ? rows.rowsLength
        : Math.max(this.#paging.estimatedTotal, newEstimatedTotal));
    // A complete window that proved the end is authoritative over a drifted
    // external count (eventCount over-counts filtered/removed events): keep
    // the discovered extent instead of relabeling toward phantom rows —
    // that relabel inflates spaceBefore under a parked viewport and yanks it.
    return rows.atEnd && rows.complete ? Math.min(raw, newEstimatedTotal) : raw;
  }

  // ---- measured-height ledger ------------------------------------------------
  // Spacers priced purely at the estimate re-map every evicted row's real
  // pixels to estimate pixels on window slides, shifting all content below by
  // Σ(measured − estimate) and forcing compensation to chase the re-map (the
  // park-war oscillation). The ledger banks each evicted row's last measured
  // height so retained content keeps its content-space position across
  // slides; only never-visited rows are priced at the estimate. Banked values
  // are a guideline, not gospel: a revisit re-measures (heights can change
  // while a row is offscreen), and the wrapper invalidates keys whose cursor
  // page changed. Disjoint window jumps (teleports, context switches) reset
  // the banks — the viewport sits inside a spacer there, so the one-time
  // re-map is invisible.

  // Record each row's PITCH (next row's top − this row's top), not its box
  // height: app rows may carry vertical margins that collapse through the
  // unstyled row wrapper, and banking box heights would under-count the
  // spacer by exactly those margins on every eviction.
  #captureRowHeights(): void {
    const el = this.#el;
    if (!el) return;
    let prevKey: string | null = null;
    let prevTop = 0;
    let prevHeight = 0;
    for (const child of queryRows(el)) {
      const key = child.getAttribute(VROW_KEY_ATTR);
      if (key === null) continue;
      const rect = child.getBoundingClientRect();
      if (prevKey !== null) {
        const pitch = rect.top - prevTop;
        if (pitch > 0) this.#rowHeights.set(prevKey, pitch);
      }
      prevKey = key;
      prevTop = rect.top;
      prevHeight = rect.height;
    }
    if (prevKey !== null && prevHeight > 0) {
      this.#rowHeights.set(prevKey, prevHeight);
    }
  }

  #keysOf(rows: RowsSnapshot<TRow>): string[] {
    const {getRowKey} = this.#options;
    const keys: string[] = [];
    const end = rows.firstRowIndex + rows.rowsLength;
    for (let i = rows.firstRowIndex; i < end; i++) {
      const row = rows.rowAt(i);
      const key = row !== undefined ? getRowKey(row) : rows.keyAt?.(i);
      keys.push(key === undefined ? `~zv-unloaded:${i}` : String(key));
    }
    return keys;
  }

  // Bank entries carry the row's label so a later disjoint jump can re-side
  // them against the new window. Labels stay comparable because a relabel
  // always shares keys with its predecessor (it shifts the same rows), so the
  // shared-key branch derives the offset and shifts stored labels, while the
  // disjoint branch is guaranteed to be offset-free.
  #reconcileLedger(
    prev: RowsSnapshot<TRow>,
    next: RowsSnapshot<TRow>,
  ): void {
    if (next.rowsEmpty) return;
    if (prev.rowsEmpty) {
      // The wrapper routes empty-page recoveries as empty -> held-window
      // round trips; restoring the identical held snapshot must not discard
      // the banks — and neither must the first window after a restore, which
      // the seeded ledger was placed there for. Any other emergence from
      // empty is a fresh space.
      if (this.#ledgerSeeded) {
        this.#ledgerSeeded = false;
      } else if (next !== this.#lastNonEmptyRows) {
        this.#resetBanks();
      }
      this.#lastNonEmptyRows = next;
      return;
    }
    this.#lastNonEmptyRows = next;
    const prevKeys = this.#keysOf(prev);
    const nextKeys = this.#keysOf(next);
    const nextLabelByKey = new Map<string, number>();
    for (let i = 0; i < nextKeys.length; i++) {
      nextLabelByKey.set(nextKeys[i], next.firstRowIndex + i);
    }
    let firstShared = -1;
    let lastShared = -1;
    for (let i = 0; i < prevKeys.length; i++) {
      if (nextLabelByKey.has(prevKeys[i])) {
        if (firstShared === -1) firstShared = i;
        lastShared = i;
      }
    }

    if (firstShared === -1) {
      for (let i = 0; i < prevKeys.length; i++) {
        this.#bankRow(prevKeys[i], prev.firstRowIndex + i, next);
      }
    } else {
      const offset =
        (nextLabelByKey.get(prevKeys[firstShared]) ?? 0) -
        (prev.firstRowIndex + firstShared);
      if (offset !== 0) this.#shiftBankLabels(offset);
      for (let i = 0; i < firstShared; i++) {
        this.#bankRow(prevKeys[i], prev.firstRowIndex + i + offset, next);
      }
      for (let i = lastShared + 1; i < prevKeys.length; i++) {
        this.#bankRow(prevKeys[i], prev.firstRowIndex + i + offset, next);
      }
    }

    this.#resideBanks(next.firstRowIndex, next.firstRowIndex + next.rowsLength);
    for (const key of nextLabelByKey.keys()) {
      this.#unbank(key);
    }
    this.#trimBankBefore(Math.max(0, next.firstRowIndex));
  }

  #bankRow(key: string, label: number, next: RowsSnapshot<TRow>): void {
    const measured = this.#rowHeights.get(key);
    if (measured === undefined) return;
    this.#unbank(key);
    if (label < next.firstRowIndex) {
      this.#bankedBefore.set(key, {px: measured, label});
      this.#bankedBeforePx += measured;
    } else if (label >= next.firstRowIndex + next.rowsLength) {
      this.#bankedAfter.set(key, {px: measured, label});
      this.#bankedAfterPx += measured;
    }
  }

  #shiftBankLabels(offset: number): void {
    for (const entry of this.#bankedBefore.values()) entry.label += offset;
    for (const entry of this.#bankedAfter.values()) entry.label += offset;
  }

  // Move entries whose label fell on the other side of the window (after a
  // disjoint jump), and drop entries whose label landed inside it — the key
  // wasn't served for that label, so the data there changed.
  #resideBanks(first: number, end: number): void {
    for (const [key, entry] of this.#bankedBefore) {
      if (entry.label < first) continue;
      this.#bankedBefore.delete(key);
      this.#bankedBeforePx -= entry.px;
      if (entry.label >= end) {
        this.#bankedAfter.set(key, entry);
        this.#bankedAfterPx += entry.px;
      }
    }
    for (const [key, entry] of this.#bankedAfter) {
      if (entry.label >= end) continue;
      this.#bankedAfter.delete(key);
      this.#bankedAfterPx -= entry.px;
      if (entry.label < first) {
        this.#bankedBefore.set(key, entry);
        this.#bankedBeforePx += entry.px;
      }
    }
  }

  #unbank(key: string): boolean {
    let changed = false;
    const before = this.#bankedBefore.get(key);
    if (before !== undefined) {
      this.#bankedBefore.delete(key);
      this.#bankedBeforePx -= before.px;
      changed = true;
    }
    const after = this.#bankedAfter.get(key);
    if (after !== undefined) {
      this.#bankedAfter.delete(key);
      this.#bankedAfterPx -= after.px;
      changed = true;
    }
    return changed;
  }

  #trimBankBefore(maxSize: number): void {
    while (this.#bankedBefore.size > maxSize) {
      let minKey: string | null = null;
      let minEntry: {px: number; label: number} | null = null;
      for (const [key, entry] of this.#bankedBefore) {
        if (minEntry === null || entry.label < minEntry.label) {
          minKey = key;
          minEntry = entry;
        }
      }
      if (minKey === null || minEntry === null) return;
      this.#bankedBefore.delete(minKey);
      this.#bankedBeforePx -= minEntry.px;
    }
  }

  #resetBanks(): void {
    if (this.#bankedBefore.size === 0 && this.#bankedAfter.size === 0) return;
    this.#bankedBefore.clear();
    this.#bankedAfter.clear();
    this.#bankedBeforePx = 0;
    this.#bankedAfterPx = 0;
  }

  #buildSnapshot(): VirtualizerSnapshot<TRow> {
    const rows = this.#rows;
    const {count, getRowKey} = this.#options;
    const {estimatedTotal, hasReachedStart, hasReachedEnd} = this.#paging;
    const effectiveEstimatedTotal = this.#effectiveEstimatedTotal();

    // Space estimates: the estimated pixel extent of the unloaded rows above
    // and below the loaded window, rendered as the content wrapper's padding
    // (the scrollbar is approximate, exactly as with any virtualized list).
    const rowEstimate = this.#rowEstimate();
    const rowsBefore = Math.max(0, rows.firstRowIndex);
    const rowsAfter = rows.atEnd
      ? 0
      : Math.max(
          0,
          effectiveEstimatedTotal - (rows.firstRowIndex + rows.rowsLength),
        );

    // The rows to render, keyed by row id when loaded so their DOM nodes
    // persist across paging — that identity is what scroll anchoring measures
    // against. Cached so items identity is stable when the window is.
    const itemsKey = [
      rows.rowAt,
      rows.firstRowIndex,
      rows.rowsLength,
      getRowKey,
    ] as const;
    let items: VirtualRow<TRow>[];
    const cached = this.#itemsCache;
    if (
      cached &&
      cached.key[0] === itemsKey[0] &&
      cached.key[1] === itemsKey[1] &&
      cached.key[2] === itemsKey[2] &&
      cached.key[3] === itemsKey[3]
    ) {
      items = cached.items;
    } else {
      items = [];
      for (
        let i = rows.firstRowIndex;
        i < rows.firstRowIndex + rows.rowsLength;
        i++
      ) {
        const row = rows.rowAt(i);
        items.push({
          index: i,
          key: row ? getRowKey(row) : (rows.keyAt?.(i) ?? defaultKeyExtractor(i)),
          row,
        });
      }
      this.#itemsCache = {key: itemsKey, items};
    }

    const total =
      count ??
      (rows.atStart && rows.atEnd
        ? rows.rowsLength
        : hasReachedStart && hasReachedEnd
          ? estimatedTotal
          : undefined);

    return {
      items,
      spaceBefore: rows.atStart
        ? 0
        : this.#bankedBeforePx +
          Math.max(0, rowsBefore - this.#bankedBefore.size) * rowEstimate,
      spaceAfter: rows.atEnd
        ? 0
        : this.#bankedAfterPx +
          Math.max(0, rowsAfter - this.#bankedAfter.size) * rowEstimate,
      rowAt: rows.rowAt,
      complete: rows.complete,
      rowsEmpty: count === undefined ? rows.rowsEmpty : count === 0,
      permalinkNotFound: rows.permalinkNotFound,
      estimatedTotal: effectiveEstimatedTotal,
      total,
      settled: this.#settled,
      atStart: rows.atStart,
      atEnd: rows.atEnd,
    };
  }

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }

  // Run a state-mutating block outside render, notifying listeners once at
  // the end if anything observable changed.
  #withNotify(fn: () => void): void {
    const before = this.#version;
    fn();
    if (this.#version !== before) {
      this.#notify();
    }
  }

  #setWarmAnchor(warm: Anchor<TStartRow> | null): void {
    const current = this.#warmAnchor;
    if (current === warm) return;
    if (current !== null && warm !== null && anchorsEqual(current, warm)) {
      return;
    }
    this.#warmAnchor = warm;
    this.#version++;
  }

  #setPaging(next: PagingState<TListContextParams, TStartRow>): void {
    if (next !== this.#paging) {
      this.#paging = next;
      this.#version++;
    }
  }

  // Replace the paging anchor. `totalDelta` grows the estimated total in the
  // same (atomic) update when the anchor change relabels the virtual
  // coordinate space; the manual anchoring re-pins the reference row across
  // the relabel, so the visible content stays put.
  #setAnchor(anchor: Anchor<TStartRow>, totalDelta = 0): void {
    const s = this.#paging;
    // Skip a re-anchor that changes nothing. #setPaging only guards by object
    // identity and this always builds a fresh paging object, so without this a
    // redundant re-anchor bumps the version → notifies → re-renders → runs
    // afterDOMUpdate → re-anchors again, an infinite loop. #evaluatePaging hits
    // this when the loaded rows sit entirely below the viewport at scroll
    // offset 0 (a window-scrolled list rendered below other page content, at
    // the top of the page): it re-selects the top anchor every commit.
    if (totalDelta === 0 && anchorsEqual(s.queryAnchor.anchor, anchor)) {
      return;
    }
    this.#warmAnchor = null;
    this.#setPaging({
      ...s,
      estimatedTotal: s.estimatedTotal + totalDelta,
      queryAnchor: {...s.queryAnchor, anchor},
    });
  }

  // ---- scroll geometry -------------------------------------------------------

  #listenScrollEnd(scroller: HTMLElement): () => void {
    const target: HTMLElement | Window =
      scroller === document.scrollingElement ? window : scroller;
    target.addEventListener('scrollend', this.#onScrollEnd);
    return () => target.removeEventListener('scrollend', this.#onScrollEnd);
  }

  #scroller(el: HTMLElement): HTMLElement {
    return this.#scrollElement ?? this.#resolveScrollElement(el);
  }

  #viewportTop(el: HTMLElement): number {
    const scroller = this.#scroller(el);
    return scroller === document.scrollingElement
      ? 0
      : scroller.getBoundingClientRect().top;
  }

  #scrollOffset(el: HTMLElement): number {
    return this.#scroller(el).scrollTop;
  }

  #viewportRect(el: HTMLElement): ScrollRect {
    if (this.#scrollRect.width > 0 || this.#scrollRect.height > 0) {
      return this.#scrollRect;
    }
    const se = this.#scroller(el);
    return {width: se.clientWidth, height: se.clientHeight};
  }

  // Scroll to an absolute offset, skipping no-op writes (same rounded offset).
  // Returns whether it actually wrote — i.e. whether the position moved.
  #setScrollTop(top: number): boolean {
    const el = this.#el;
    if (!el) return false;
    const scroller = this.#scroller(el);
    const before = scroller.scrollTop;
    if (Math.round(before) === Math.round(top)) return false;
    this.#programmaticScroll = true;
    scroller.scrollTop = top;
    if (scroller.scrollTop === before) {
      if (this.#expectedScrollOffset === null) {
        this.#programmaticScroll = false;
      }
      return false;
    }
    // The clamped post-write position is what the async scroll event will
    // report for this write; a coalesced event at any other offset means the
    // user moved too and must be classified as a user scroll.
    this.#expectedScrollOffset = scroller.scrollTop;
    return true;
  }

  // ---- momentum-safe scroll anchoring ----------------------------------------
  // Pin one keyed "reference" row; whenever the loaded rows change size above
  // it, measure how far it moved and put it back. In manual mode (native
  // overflow-anchor disabled) this is the whole anchoring story: idle we fold
  // the correction into scrollTop; during a touch gesture we hold it as a
  // margin-top on the content wrapper — writing scrollTop mid-momentum is
  // ignored / cancels the fling on iOS, while a layout shift is fine — and
  // reconcile margin→scrollTop when the gesture ends. In native mode the same
  // measurement runs as a residual corrector for the cases the browser's
  // anchoring provably misses (see #measureAndCompensate).

  // The element that carries the held margin: the rows' content wrapper (it
  // survives paging, unlike the first row). Margin, not the wrapper's padding:
  // the hold is usually negative (pull content up) and padding clamps at 0 —
  // and `padding-top` is the consumer's `spaceBefore` binding, which their
  // next render would clobber. Falls back to the first row itself when rows
  // are direct children of the scroll container, where a margin on it would
  // land outside the scrollable content and shift nothing.
  #holdTarget(el: HTMLElement): HTMLElement | null {
    const first = firstRow(el);
    if (!first) return null;
    const parent = first.parentElement;
    return parent && parent !== this.#scroller(el) ? parent : first;
  }

  // Apply the held correction as a margin-top on the hold target (px is
  // -pendingJump: negative pulls the content up).
  #applyHold(px: number): void {
    const el = this.#el;
    const target = el ? this.#holdTarget(el) : null;
    const prev = this.#holdEl;
    if (prev && prev !== target) prev.style.marginTop = '';
    this.#holdEl = px !== 0 ? target : null;
    if (target) target.style.marginTop = px !== 0 ? `${px}px` : '';
  }

  // If the hold carrier changed while a hold is applied (only possible in the
  // first-row fallback — the wrapper survives paging), move the margin to the
  // new carrier (pre-paint, so nothing shifts visibly).
  #migrateHold(): void {
    if (this.#holdEl === null) return;
    const el = this.#el;
    const target = el ? this.#holdTarget(el) : null;
    if (target !== this.#holdEl) {
      this.#applyHold(-this.#anchorState.pendingJump);
    }
  }

  // A row rect's top position in content (document) coordinates — the scroll
  // offset and the held margin folded out. Content coordinates make the
  // measurement scroll-invariant: a measure landing between a scrollTop write
  // and its scroll event (before #onScrollOffset re-bases the anchor) must not
  // mistake the scroll itself for content movement and "compensate" it away.
  #anchorOffsetOf(el: HTMLElement, rect: DOMRect): number {
    return (
      rect.top -
      this.#viewportTop(el) +
      this.#scrollOffset(el) +
      this.#anchorState.pendingJump
    );
  }

  #refreshAnchor(): void {
    const el = this.#el;
    if (!el) return;
    const vTop = this.#viewportTop(el);
    // Top-most visible row (first whose bottom is below the viewport top), the
    // same reference the browser's native scroll anchoring would pick. When
    // the viewport sits inside a spacer, this falls back to the first row
    // below it — a fine pin for manual mode, but native mode must know the
    // difference (see #anchorVisible in #measureAndCompensate). Zero-height
    // rows are excluded, matching the native spec: a collapsed row (a stitch
    // wrapper whose detail hasn't loaded) pins by its top edge, which stays
    // put while the row grows downward — anchoring to it lets everything
    // below sweep uncompensated.
    let ref: HTMLElement | null = null;
    for (const child of queryRows(el)) {
      const rect = child.getBoundingClientRect();
      if (rect.height >= 1 && rect.bottom > vTop + 0.5) {
        ref = child;
        break;
      }
    }
    this.#anchorKey = ref?.getAttribute(VROW_KEY_ATTR) ?? null;
    this.#anchorOffset = ref
      ? this.#anchorOffsetOf(el, ref.getBoundingClientRect())
      : 0;
    this.#anchorViewportTop = ref
      ? ref.getBoundingClientRect().top - vTop
      : 0;
    this.#anchorVisible =
      ref !== null &&
      ref.getBoundingClientRect().top <
        vTop + this.#viewportRect(el).height;
    const scroller = this.#scroller(el);
    this.#anchorAtBottom =
      scroller.scrollHeight -
        this.#scrollOffset(el) -
        this.#viewportRect(el).height <=
      4;
  }

  // The single correction choke point: idle → scrollTop; mid-gesture → hold as
  // the content-wrapper margin, owed to the reconcile at gesture end.
  #compensate(delta: number): void {
    const el = this.#el;
    if (!el) return;
    // The target is a content-space position, which neither correction moves
    // (a scrollTop write by definition; the hold's shift is folded back out by
    // #anchorOffsetOf via pendingJump). Re-baseline it so the same growth
    // isn't re-compensated on the next measure.
    this.#anchorOffset += delta;
    if (this.#anchorState.isScrolling && this.#touchScroll) {
      this.#anchorState.pendingJump += delta;
      this.#applyHold(-this.#anchorState.pendingJump);
    } else {
      this.#setScrollTop(this.#scrollOffset(el) + delta);
    }
  }

  #measureAndCompensate(): void {
    // Stand down while another mechanism owns the scroll position: a permalink
    // jump scrolling its target to the top, or a list-context change resetting
    // the list.
    if (
      this.#anchorSuppressed ||
      !this.#isListContextCurrent() ||
      this.#pendingPermalinkScroll !== null
    ) {
      return;
    }
    // Native-mode residual: measured VIEWPORT-RELATIVE, so it can never
    // double-apply a shift the browser's own anchoring already held (a held
    // mutation leaves the anchor's viewport position unchanged → delta 0),
    // while a shift the browser missed — its anchor node destroyed by a
    // window replacement, which our key-based reference survives — is
    // compensated exactly once. One writer per mutation, by construction.
    // Skip writes mid-fling: a residual write during momentum cancels it.
    if (!this.#manual()) {
      if (this.#gestureBusy()) return;
      const nativeEl = this.#el;
      if (!nativeEl) return;
      if (this.#scrollOffset(nativeEl) <= 0) {
        this.#refreshAnchor();
        return;
      }
      const nativeKey = this.#anchorKey;
      const nativeRef =
        nativeKey !== null ? findRow(nativeEl, nativeKey) : null;
      if (!nativeRef) {
        this.#refreshAnchor();
        return;
      }
      if (!this.#anchorVisible) {
        // Parked inside a spacer: the reference is the first row below the
        // viewport. Compensating its movement would yank the parked position
        // without stabilizing anything visible — re-pick instead.
        this.#refreshAnchor();
        return;
      }
      const delta =
        nativeRef.getBoundingClientRect().top -
        this.#viewportTop(nativeEl) -
        this.#anchorViewportTop;
      if (Math.abs(delta) >= 0.5) {
        this.#setScrollTop(this.#scrollOffset(nativeEl) + delta);
      }
      this.#refreshAnchor();
      return;
    }
    const el = this.#el;
    if (!el) return;
    // If the hold carrier changed (first-row fallback only), re-pin it before
    // measuring so the hold isn't double-counted as movement.
    this.#migrateHold();
    // Match native scroll anchoring, which the spec suppresses at scroll
    // offset 0: a prepend there should be *revealed* (push content down), not
    // compensated away. Re-base to the new top row instead of pinning the old
    // one. (`<= 0` also covers iOS rubber-band overscroll.)
    if (this.#scrollOffset(el) <= 0) {
      this.#refreshAnchor();
      return;
    }
    // At-bottom stand-down: prevents double compensation against an engaged
    // stick-to-bottom repin.
    if (this.#anchorAtBottom) {
      this.#refreshAnchor();
      return;
    }
    const key = this.#anchorKey;
    const ref = key !== null ? findRow(el, key) : null;
    if (!ref) {
      // No valid reference yet, or it scrolled out of the loaded window —
      // adopt the current topmost visible row.
      this.#refreshAnchor();
      return;
    }
    const rect = ref.getBoundingClientRect();
    const delta = this.#anchorOffsetOf(el, rect) - this.#anchorOffset;
    if (Math.abs(delta) < 0.5) return;
    this.#compensate(delta);
  }

  // Fold any owed jump into scrollTop while the margin still holds the pixels,
  // then clear the held margin (one paint, no visible jump).
  #flushHold(): boolean {
    const el = this.#el;
    if (el && this.#anchorState.pendingJump !== 0) {
      this.#setScrollTop(
        this.#scrollOffset(el) + this.#anchorState.pendingJump,
      );
      this.#anchorState.pendingJump = 0;
      this.#applyHold(0);
      return true;
    }
    return false;
  }

  // End of a scroll gesture: reconcile the held margin, re-base the anchor,
  // and re-evaluate paging at the settled position.
  #endScrolling(): void {
    if (!this.#anchorState.isScrolling) return;
    this.#anchorState.isScrolling = false;
    this.#touchScroll = false;
    this.#fingerDown = false;
    this.#flushHold();
    this.#refreshAnchor();
    this.#evaluate();
  }

  // Lift anchoring suppression once the reset list has loaded, and adopt a
  // fresh reference from the settled list.
  #liftAnchorSuppression(): void {
    if (
      this.#anchorSuppressed &&
      this.#isListContextCurrent() &&
      this.#rows.complete
    ) {
      this.#anchorSuppressed = false;
      this.#refreshAnchor();
    }
  }

  // ---- event handlers --------------------------------------------------------
  // Gesture end is driven by the native `scrollend` event (guaranteed by the
  // supported browsers — see the Safari 26 requirement in the README), plus
  // touch state: a gesture never ends while a finger is down, and a tap that
  // never scrolled ends at touchend (no scrolling → no scrollend).

  #onScrollOffset = (offset: number): void => {
    const at = performance.now();
    const elapsed = at - this.#lastScrollAt;
    if (elapsed > 0 && elapsed < 250) {
      this.#scrollVelocity = Math.abs(offset - this.#lastScrollOffset) / elapsed;
    } else if (elapsed >= 250) {
      this.#scrollVelocity = 0;
    }
    this.#lastScrollAt = at;
    this.#lastScrollOffset = offset;
    const expected = this.#expectedScrollOffset;
    const programmatic =
      this.#programmaticScroll &&
      expected !== null &&
      Math.abs(offset - expected) <= 1;
    this.#programmaticScroll = false;
    this.#expectedScrollOffset = null;
    // A user / momentum scroll (not our own compensation / reconcile /
    // restore / permalink write) re-bases the anchor on the current topmost
    // row — via scroll events, not only touchstart, so it also fires for
    // trackpad / wheel scrolling that emits no touch events. Both modes keep
    // the anchor fresh (native mode needs it for the residual pass in
    // #measureAndCompensate); only manual mode arms the gesture/hold
    // machinery.
    if (!programmatic) {
      if (this.#manual()) {
        this.#anchorState.isScrolling = true;
        this.#gestureScrolled = true;
      }
      // The user took the wheel: an armed end jump must not slam them back
      // to the bottom on the next commit.
      this.#pendingEndScroll = false;
      this.#refreshAnchor();
    }
    // Inside #withNotify so the settled → false version bump is part of the
    // baseline diff — otherwise a scroll that changes nothing else would
    // leave listeners rendering (and querying with) a stale `settled: true`.
    // The core's own writes are invisible here entirely: every #setScrollTop
    // site runs inside a commit whose paging pass evaluates AFTER the write,
    // so re-evaluating from the async event only re-reads geometry that later
    // commits may have changed since (the torn-commit re-anchors), and
    // resetting the settle clock prolongs exactly the churn it reacts to.
    if (programmatic) return;
    this.#withNotify(() => {
      this.#resetSettleTimer();
      this.#evaluate();
    });
  };

  #onScrollEnd = (): void => {
    if (this.#manual()) {
      // A gesture still under an active finger hasn't really ended.
      if (this.#fingerDown) return;
      this.#withNotify(() => this.#endScrolling());
    }
    // Flush the position the moment scrolling ends, cancelling the pending
    // debounce. The debounce coalesces mid-scroll writes (and keeps us under
    // history-API rate limits), but on its own it loses the position when the
    // user navigates within the debounce window right after stopping — e.g.
    // scrolling a list then clicking a row. `scrollend` is that "stopped"
    // signal, so persist synchronously here.
    this.#persistNow();
  };

  #onTouchStart = (): void => {
    this.#fingerDown = true;
    this.#touchScroll = true;
    // Arm the hold path immediately so a correction landing between
    // touchstart and the first scroll event never writes scrollTop under an
    // active finger.
    this.#anchorState.isScrolling = true;
    this.#gestureScrolled = false;
  };

  #onTouchEnd = (): void => {
    this.#fingerDown = false;
    if (!this.#gestureScrolled) {
      // A tap: nothing scrolled, so no scrollend is coming — end now.
      this.#withNotify(() => this.#endScrolling());
    }
    // Otherwise momentum (or the just-finished drag) concludes with the
    // browser's scrollend, which reconciles via #onScrollEnd.
  };

  // Scroll-driven evaluation (replaces the old scrollTick re-render): paging,
  // page size, and persist scheduling react to fresh DOM geometry directly.
  #evaluate(): void {
    this.#updatePageSize();
    this.#evaluatePaging();
    this.#schedulePersist();
  }

  // ---- settle ----------------------------------------------------------------

  #resetSettleTimer(): void {
    if (this.#settled) {
      this.#settled = false;
      this.#version++;
    }
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => {
      this.#settled = true;
      this.#version++;
      this.#options.onSettled?.();
      this.#notify();
    }, this.#options.settleTime ?? 2000);
  }

  // ---- rows/options-driven transitions (afterDOMUpdate) -----------------------

  // The configured page-size floor: `minPageSize` (evened — paging halves
  // pages around permalinks), defaulting to MIN_PAGE_SIZE.
  #minPageSize(): number {
    const min = this.#options.minPageSize;
    return min === undefined ? MIN_PAGE_SIZE : makeEven(Math.max(2, min));
  }

  #updatePageSize(): void {
    // A pageSize ratchet re-hashes the permalink halves mid-landing, flipping
    // the window back to incomplete (a visible blink under atomic mounting).
    // Hold the boot size until paging re-bases off the permalink.
    if (this.#paging.queryAnchor.anchor.kind === 'permalink') return;
    const min = this.#minPageSize();
    const el = this.#el;
    const height = el ? this.#viewportRect(el).height : 0;
    const screenHeight =
      typeof globalThis.innerHeight === 'number' && globalThis.innerHeight > 0
        ? globalThis.innerHeight
        : height;
    const measuredHeight = Math.min(height, screenHeight);
    const newPageSize =
      measuredHeight > 0
        ? Math.max(
            min,
            makeEven(Math.ceil(measuredHeight / this.#rowEstimate()) * 3),
          )
        : min;
    if (newPageSize > this.#pageSize) {
      this.#pageSize = newPageSize;
      this.#version++;
    }
  }

  #applyReachedLatches(): void {
    const s = this.#paging;
    const hasReachedStart = s.hasReachedStart || this.#rows.atStart;
    const hasReachedEnd = s.hasReachedEnd || this.#rows.atEnd;
    if (
      hasReachedStart !== s.hasReachedStart ||
      hasReachedEnd !== s.hasReachedEnd
    ) {
      this.#setPaging({...s, hasReachedStart, hasReachedEnd});
    }
  }

  // The estimated total is a monotonic high-water mark of the discovered
  // extent: propose the current extent (exact when both ends are loaded) and
  // keep the max.
  #bumpEstimatedTotal(): void {
    const rows = this.#rows;
    if (!rows.complete) return;
    const proposed =
      rows.atStart && rows.atEnd
        ? rows.rowsLength
        : rows.firstRowIndex + rows.rowsLength;
    if (proposed > this.#paging.estimatedTotal) {
      this.#setPaging({...this.#paging, estimatedTotal: proposed});
    }
  }

  // Keep the anchor index non-negative and collapse phantom space at the top.
  // Both branches relabel the virtual coordinate space, so the estimated total
  // moves by the same offset (atomically, via #setAnchor).
  #relabelAnchor(): void {
    const rows = this.#rows;
    // `complete` also gates out the wrapper's served-while-loading window,
    // whose firstRowIndex/atStart/atEnd may belong to a previous anchor's
    // label space — relabeling against those coordinates would corrupt the
    // current anchor.
    if (rows.rowsEmpty || !rows.complete || !this.#isListContextCurrent()) {
      return;
    }
    const anchor = this.#paging.queryAnchor.anchor;
    if (rows.firstRowIndex < 0) {
      const placeholderRows = !rows.atStart ? NUM_ROWS_FOR_LOADING_SKELETON : 0;
      const offset = -rows.firstRowIndex + placeholderRows;
      this.#setAnchor({...anchor, index: anchor.index + offset}, offset);
      this.#rearmPermalinkAfterRelabel();
      return;
    }
    if (rows.atStart && rows.firstRowIndex > 0) {
      this.#setAnchor(TOP_ANCHOR as Anchor<TStartRow>, -rows.firstRowIndex);
      this.#rearmPermalinkAfterRelabel();
      return;
    }
    this.#rebasePermalinkToEstimatedIndex(anchor);
    const total = this.#effectiveEstimatedTotal();
    const windowEnd = rows.firstRowIndex + rows.rowsLength;
    if (rows.atEnd && !rows.atStart && windowEnd !== total) {
      const offset = total - windowEnd;
      this.#setAnchor({...anchor, index: anchor.index + offset}, 0);
      this.#rearmPermalinkAfterRelabel();
    }
  }

  // A settled permalink window lives in anchor-relative labels — the
  // scrollbar shows only the loaded window until an edge re-bases it. With a
  // supplied `count` and an index estimator, re-base once into estimated
  // absolute space so the scrollbar reflects the whole list immediately;
  // edge discovery later corrects the estimate exactly (the relabel shares
  // keys, so the ledger shifts banked labels and anchoring keeps the visible
  // content stationary).
  #rebasePermalinkToEstimatedIndex(anchor: Anchor<TStartRow>): void {
    const rows = this.#rows;
    const {count, estimateRowIndex} = this.#options;
    if (
      anchor.kind !== 'permalink' ||
      this.#permalinkRebased ||
      !rows.complete ||
      count === undefined ||
      count < rows.rowsLength
    ) {
      return;
    }
    // A window that reached an edge is already in absolute space (the start
    // exactly; the end via the atEnd relabel aligning to the engaged count) —
    // no estimate needed, just let `count` engage.
    if ((rows.atStart && rows.firstRowIndex === 0) || rows.atEnd) {
      this.#permalinkRebased = true;
      this.#version++;
      return;
    }
    if (rows.atStart || estimateRowIndex === undefined) {
      return;
    }
    const targetRow = rows.permalinkRow;
    if (targetRow === undefined) return;
    const estimated = estimateRowIndex(targetRow);
    if (estimated === null || estimated === undefined) return;

    const beforeInWindow = anchor.index - rows.firstRowIndex;
    const afterInWindow = rows.firstRowIndex + rows.rowsLength - anchor.index;
    const clamped = Math.round(
      Math.max(beforeInWindow, Math.min(estimated, count - afterInWindow)),
    );
    this.#permalinkRebased = true;
    const offset = clamped - anchor.index;
    if (offset === 0) {
      this.#version++;
      return;
    }
    this.#setAnchor({...anchor, index: anchor.index + offset}, offset);
    this.#rearmPermalinkAfterRelabel();
  }

  // A relabel rewrites the coordinate space under an active permalink
  // landing; re-arm the pending scroll so the target is re-located under the
  // new labels instead of stranding the viewport where the old ones were.
  // Only while the paging anchor is still the permalink: once paging moved
  // off it (edge re-anchors, top resets), the single query is disabled and
  // the target may be gone, so a re-arm would latch the pending scroll open
  // forever — killing paging and compensation.
  #rearmPermalinkAfterRelabel(): void {
    const {permalinkID} = this.#options;
    if (this.#paging.queryAnchor.anchor.kind !== 'permalink') return;
    if (permalinkID && permalinkID === this.#appliedPermalinkID) {
      this.#pendingPermalinkScroll = permalinkID;
    }
  }

  // listContextParams is compared by identity: a new reference means "new
  // context" and resets the list. A reference that changed while its content
  // did not is the signature of an un-memoized inline literal (e.g.
  // `listContextParams: {}` recreated every render) — the reset then fires on
  // every commit and pagination can never advance. Warn once so the bug is
  // diagnosable instead of just "the list keeps jumping to the top".
  #warnOnListContextIdentityChurn(): void {
    if (this.#warnedListContextChurn) return;
    const prev = this.#paging.queryAnchor.listContextParams;
    const next = this.#options.listContextParams;

    let prevJSON: string | undefined;
    let nextJSON: string | undefined;
    try {
      prevJSON = JSON.stringify(prev);
      nextJSON = JSON.stringify(next);
    } catch {
      return;
    }

    // If either side can't be represented in JSON, don't attempt this heuristic.
    if (prevJSON === undefined || nextJSON === undefined) return;

    if (prevJSON === nextJSON) {
      this.#warnedListContextChurn = true;
      if (typeof console !== 'undefined') {
        console.warn(
          'zero-virtual: listContextParams changed identity without changing ' +
            'content. It is compared by identity (===) and every change ' +
            'resets the list, so pass a stable reference (a module constant ' +
            'or a memo) instead of recreating the object each render.',
        );
      }
    }
  }

  // The restore / context-reset / permalink-navigation block. Runs only when
  // its inputs changed (the old effect's dependency semantics): a new
  // persisted state, a new permalinkID, or a context mismatch.
  #restoreOrReset(): void {
    const eff = this.#effectiveScrollState();
    const {permalinkID, listContextParams} = this.#options;
    const scrollStateChanged = eff !== this.#appliedScrollState;
    const permalinkChanged = permalinkID !== this.#appliedPermalinkID;

    // Restoring a scroll position or resolving a permalink both need the scroll
    // element attached — to write scrollTop, or to locate the target row. If it
    // isn't attached yet (a host that mounts its scroll container lazily, e.g.
    // after measuring available space, attaches it on a later commit), defer
    // *without* recording this state as applied: otherwise the write silently
    // no-ops against the missing element, yet the state counts as applied, so
    // the commit that finally attaches skips the restore as already done. Bail
    // instead, so that later commit actually performs it.
    if ((eff || permalinkID) && !this.#el) {
      return;
    }

    this.#appliedScrollState = eff;
    this.#appliedPermalinkID = permalinkID;
    // Reset only on an actual permalink navigation: this pass runs every
    // commit, and clearing the flag unconditionally re-arms the estimated
    // re-base each time — its version bump then drives notify → commit →
    // re-base forever, a microtask loop that wedges the renderer whenever
    // the re-base path is reachable (target near a proven edge).
    if (permalinkChanged) {
      this.#permalinkRebased = false;
    }

    if (
      this.#isListContextCurrent() &&
      !scrollStateChanged &&
      !permalinkChanged
    ) {
      return;
    }

    // A list-context (sort/filter) change resets the list: drop the anchor and
    // suppress it until the new data loads, so we don't adopt or pin a stale
    // reference row from the outgoing list.
    if (!this.#isListContextCurrent()) {
      this.#warnOnListContextIdentityChurn();
      this.#anchorKey = null;
      this.#anchorSuppressed = true;
      this.#ledgerSeeded = false;
      this.#resetBanks();
    }

    if (eff) {
      // Re-base the anchor on a real restore (the write actually moves the
      // position), but not on a same-position persist refresh which must
      // leave the live anchor alone.
      if (this.#setScrollTop(eff.scrollTop)) {
        this.#anchorKey = null;
        this.#refreshAnchor();
      }
      this.#seedLedger(eff);
      this.#setPaging(restoredPagingState(eff, listContextParams));
    } else if (permalinkID) {
      // Clicking an already-visible row just highlights it; a URL / deep-link
      // navigation targets an off-screen (or not-yet-loaded) row, so re-anchor
      // on it and scroll it to the top (in #retryPendingPermalinkScroll).
      const el = this.#el;
      const targetEl = el ? findRow(el, permalinkID) : null;
      let targetVisible = false;
      if (el && targetEl) {
        const vTop = this.#viewportTop(el);
        targetVisible = rectInViewport(
          targetEl.getBoundingClientRect(),
          vTop,
          vTop + this.#viewportRect(el).height,
        );
      }
      if (!targetVisible) {
        this.#pendingPermalinkScroll = permalinkID;
        if (!targetEl) {
          // The row isn't loaded — re-anchor on it to load its page. (A
          // loaded but off-screen row is left in place and just scrolled to.)
          this.#setPaging(permalinkPagingState(permalinkID, listContextParams));
        }
      }
    } else {
      this.#anchorKey = null;
      this.#setScrollTop(0);
      this.#refreshAnchor();
      this.#setPaging({
        estimatedTotal: 0,
        hasReachedStart: true,
        hasReachedEnd: false,
        queryAnchor: {
          anchor: TOP_ANCHOR as Anchor<TStartRow>,
          listContextParams,
        },
      });
    }
  }

  // When a URL / deep-link navigation targeted an off-screen permalink row,
  // scroll it to the top once it has rendered. Uses #setScrollTop (not
  // scrollIntoView) so it flags the scroll as programmatic and moves the
  // offset off zero — both needed to stop paging from re-anchoring to the top
  // of the window while the target's context loads. The row can move as rows
  // stream in around it, so retry on each change until loading settles.
  #retryPendingEndScroll(): void {
    if (!this.#pendingEndScroll) return;
    // An active permalink landing owns the scroll position; an end jump armed
    // alongside it (count changes, estimate corrections) must yield rather
    // than stomp the landing to the bottom.
    if (this.#pendingPermalinkScroll !== null) {
      this.#pendingEndScroll = false;
      return;
    }
    const el = this.#el;
    if (!el) return;
    const rows = this.#rows;
    if (rows.rowsEmpty) return;
    this.#flushHold();
    const scroller = this.#scroller(el);
    // Re-base anchoring on the landed bottom: the write is programmatic, so
    // no scroll event refreshes the anchor, and a stale reference (with a
    // stale #anchorAtBottom) would compensate later shrinks above a position
    // that stick-to-bottom owns. Stay armed while each re-assert still moves
    // the position — the bottom keeps receding as landed rows measure taller
    // than their estimates — and disarm once a commit finds it stable (a
    // user scroll also disarms, in #onScrollOffset).
    // Fires on incomplete (client-cache) windows too: the write runs in
    // afterDOMUpdate, pre-paint, so the first painted frame is already
    // bottomed, and every measurement burst afterwards (heavy rows and
    // images landing during the server round trip) is re-pinned in its own
    // commit instead of drifting the viewport off the bottom. A no-op write
    // only disarms once the window is complete — before that, quiet commits
    // keep the pin armed for the growth still coming.
    if (this.#setScrollTop(scroller.scrollHeight)) {
      this.#anchorKey = null;
      this.#refreshAnchor();
    } else if (rows.complete) {
      this.#pendingEndScroll = false;
    }
  }

  #retryPendingPermalinkScroll(): void {
    const pending = this.#pendingPermalinkScroll;
    if (pending === null) return;
    if (pending !== this.#options.permalinkID) {
      // The permalink changed before we scrolled — drop the stale request.
      this.#pendingPermalinkScroll = null;
      return;
    }
    const el = this.#el;
    if (!el) return;
    // The permalink window mounts atomically: until it is complete the DOM
    // still shows the previous window, and a scroll computed against it (or a
    // clear) would act on geometry the mount is about to replace.
    if (
      this.#paging.queryAnchor.anchor.kind === 'permalink' &&
      !this.#rows.complete
    ) {
      return;
    }
    // The DOM row is keyed by `getRowKey`, which need not equal `permalinkID`:
    // apps routinely deep-link by a human-friendly id (a short id / slug) while
    // keying rows by something else (a uuid). Locate the row by the resolved
    // target row's key, falling back to the permalink id itself until it loads.
    const targetRow = this.#rows.permalinkRow;
    const targetKey =
      targetRow !== undefined ? this.#options.getRowKey(targetRow) : pending;
    const target = findRow(el, targetKey);
    if (!target) {
      // Not rendered yet — keep the request open and retry once it loads,
      // unless the row genuinely doesn't exist or paging has moved off the
      // permalink anchor (the single query is disabled there, so the target
      // can never load and the request is unfulfillable).
      if (
        this.#rows.permalinkNotFound ||
        this.#paging.queryAnchor.anchor.kind !== 'permalink'
      ) {
        this.#pendingPermalinkScroll = null;
      }
      return;
    }
    // Commit any held margin so the target's rect and our write are relative
    // to the real scroll offset, not a shifted layout.
    this.#flushHold();
    const before = this.#scrollOffset(el);
    const rect = target.getBoundingClientRect();
    const viewportHeight = this.#viewportRect(el).height;
    const delta =
      rect.top -
      (this.#viewportTop(el) +
        Math.max(0, (viewportHeight - rect.height) / 2));
    if (Math.abs(delta) <= 1) {
      // Reached the center: settle the request. The window only paints once
      // complete, and an in-flight landing that a relabel moves re-arms via
      // #rearmPermalinkAfterRelabel — an open-ended request here only risks
      // latching.
      this.#pendingPermalinkScroll = null;
      // Re-base anchoring on the landed position so later prepends and
      // relabels pin the target row, not whichever row was the reference
      // before the programmatic jump. Refresh immediately: a nulled key
      // would otherwise leave the next commit's compensation without a
      // reference (a one-commit hole after every landing write).
      this.#anchorKey = null;
      this.#refreshAnchor();
      return;
    }
    this.#setScrollTop(before + delta);
    this.#anchorKey = null;
    this.#refreshAnchor();
    // The row keeps moving as its context streams in (it may briefly clamp
    // short of the top), so keep retrying until loading has settled.
    if (this.#rows.complete) {
      this.#pendingPermalinkScroll = null;
    }
  }

  // One ResizeObserver over the loaded rows, re-attached when the row set
  // changes: catches async row resizes (dynamic heights resolving after
  // layout). border-box so padding/border changes are caught too.
  #reobserveRows(): void {
    const el = this.#el;
    if (!this.#manual() || !el || typeof ResizeObserver === 'undefined') {
      return;
    }
    const items = this.getSnapshot().items;
    if (items === this.#observedItems && this.#resizeObserver) return;
    this.#observedItems = items;
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = new ResizeObserver(() =>
      this.#withNotify(() => this.#measureAndCompensate()),
    );
    for (const child of queryRows(el)) {
      this.#resizeObserver.observe(child, {box: 'border-box'});
    }
  }

  // ---- paging ----------------------------------------------------------------

  #evaluatePaging(): void {
    if (this.#pagingCooldown) return;
    const versionBefore = this.#version;
    this.#evaluatePagingInner();
    if (this.#version !== versionBefore) {
      this.#scheduleReevaluate();
    }
  }

  #scheduleReevaluate(): void {
    if (this.#pagingCooldown || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this.#pagingCooldown = true;
    const release = () => {
      this.#pagingCooldown = false;
      this.#withNotify(() => this.#evaluate());
    };

    if (this.#scrollVelocity > 0.5) {
      setTimeout(release, 180);
    } else {
      requestAnimationFrame(release);
    }
  }

  #evaluatePagingInner(): void {
    const rows = this.#rows;
    if (!this.#isListContextCurrent() || rows.rowsEmpty || !rows.complete) {
      return;
    }
    if (this.#programmaticScroll) return;
    if (this.#pendingPermalinkScroll !== null) {
      // A permalink jump is settling: don't re-anchor to the window edge while
      // the target's context is still loading.
      return;
    }
    const el = this.#el;
    if (!el) return;

    // Which loaded rows are currently visible (by data-index)? Rows are in
    // DOM order, so once one starts below the viewport bottom the rest do too.
    const elTop = this.#viewportTop(el);
    const elBottom = elTop + this.#viewportRect(el).height;
    let firstVisible = Infinity;
    let lastVisible = -Infinity;
    let lastRectAboveViewportBottom: DOMRect | null = null;
    for (const child of queryRows(el)) {
      const rect = child.getBoundingClientRect();
      if (rect.top >= elBottom) break;
      lastRectAboveViewportBottom = rect;
      if (rectInViewport(rect, elTop, elBottom)) {
        const idx = Number(child.getAttribute(VROW_INDEX_ATTR));
        if (idx < firstVisible) firstVisible = idx;
        if (idx > lastVisible) lastVisible = idx;
      }
    }
    // Both distances are 0 when the corresponding edge row is visible.
    const threshold = Math.max(
      this.#options.overscan ?? 5,
      getNearPageEdgeThreshold(this.#pageSize, this.#options.nearEdgeFraction),
    );

    const updateAnchorForEdge = (
      targetIndex: number,
      type: 'forward' | 'backward',
      indexOffset: number,
    ) => {
      const index = toBoundIndex(
        targetIndex,
        rows.firstRowIndex,
        rows.rowsLength,
      );
      const row = rows.cursorAt?.(index) ?? rows.rowAt(index);
      assert(row !== undefined || type === 'forward');
      const toStartRow = this.#options.toStartRow;
      const startRow =
        row === undefined ? undefined : toStartRow ? toStartRow(row) : row;
      this.#setAnchor({
        index: index + indexOffset,
        kind: type,
        startRow,
      } as Anchor<TStartRow>);
    };

    if (firstVisible === Infinity) {
      // No loaded row is visible: a far jump (scrollbar drag, instant
      // scrollTop write) put the viewport entirely inside the wrapper's
      // padding, so the
      // edge-distance logic below has nothing to react to and paging would
      // stall. Recover: a jump to the very top re-anchors at the start
      // directly; otherwise cascade a page toward the viewport from the
      // nearer edge of the loaded window (cursor-based paging can't teleport
      // to an arbitrary index).
      const first = firstRow(el);
      if (!first) return;
      if (this.#gestureBusy()) {
        this.#scheduleReevaluate();
        return;
      }
      const rowEstimate = this.#rowEstimate();
      if (first.getBoundingClientRect().top >= elBottom) {
        // The loaded window is entirely below the viewport. Two ways to get
        // here: we're at the start of the list, which renders below other page
        // content (a window-scrolled list under a header/detail) and the user
        // hasn't scrolled down to it yet — there is nothing to page, the rows
        // are already loaded and the user scrolls into them; or the viewport
        // jumped up into the padding above a mid-list window, which pages
        // backward toward the viewport. Paging backward at the start would
        // anchor before row 0 and load an empty page, emptying the list.
        if (this.#scrollOffset(el) <= 0 || rows.atStart) {
          this.#setAnchor(TOP_ANCHOR as Anchor<TStartRow>);
        } else {
          const jumpRows = Math.ceil(
            (first.getBoundingClientRect().top - elBottom) / rowEstimate,
          );
          if (!this.#teleport(rows.firstRowIndex - jumpRows)) {
            updateAnchorForEdge(rows.firstRowIndex, 'backward', 0);
          }
        }
      } else {
        // The window is above the viewport — the jump went down.
        if (this.#atKnownEnd(rows)) {
          return;
        }
        // A jump that reached the bottom of the current (estimated) extent is
        // an end-jump intent, not a mid-list target: anchor on the true last
        // page and re-assert the bottom once the landing has measured — the
        // estimate-based scrollHeight the jump aimed at moves when real row
        // heights land (the boot end-anchor machinery already handles the
        // retry-until-complete part).
        const scroller = this.#scroller(el);
        const atEstimatedBottom =
          this.#scrollOffset(el) + this.#viewportRect(el).height >=
          scroller.scrollHeight - rowEstimate;
        if (atEstimatedBottom) {
          this.#setAnchor({
            index: this.#effectiveEstimatedTotal(),
            kind: 'backward',
            startRow: null,
          } as Anchor<TStartRow>);
          this.#pendingEndScroll = true;
          return;
        }
        const lastIndex = rows.firstRowIndex + rows.rowsLength - 1;
        const jumpRows = lastRectAboveViewportBottom
          ? Math.floor((elTop - lastRectAboveViewportBottom.bottom) / rowEstimate)
          : 0;
        if (!this.#teleport(lastIndex + 1 + jumpRows)) {
          updateAnchorForEdge(lastIndex, 'forward', 1);
        }
      }
      return;
    }

    if (rows.atStart && rows.firstRowIndex !== 0) {
      const wasPermalink =
        this.#paging.queryAnchor.anchor.kind === 'permalink';
      this.#setAnchor(TOP_ANCHOR as Anchor<TStartRow>);
      // Re-locate an active permalink landing under the reset labels; a reset
      // reached by ordinary paging must not re-arm (the target may be gone,
      // and the pending scroll would latch open forever).
      if (wasPermalink && this.#options.permalinkID) {
        this.#pendingPermalinkScroll = this.#options.permalinkID;
      }
      return;
    }

    const distanceFromStart = firstVisible - rows.firstRowIndex;
    const distanceFromEnd =
      rows.firstRowIndex + rows.rowsLength - 1 - lastVisible;

    const needsBackward =
      !this.#atKnownStart(rows) && distanceFromStart <= threshold;
    const needsForward =
      !this.#atKnownEnd(rows) && distanceFromEnd <= threshold;
    if (needsBackward || needsForward) {
      if (this.#gestureBusy()) {
        this.#scheduleReevaluate();
        return;
      }
    }
    const visibleSpan = lastVisible - firstVisible + 1;
    const centerOffset = Math.max(
      threshold + 1,
      Math.floor((this.#pageSize - visibleSpan) / 2),
    );

    if (needsBackward) {
      const warm = this.#warmAnchor;
      if (
        warm !== null &&
        warm.kind === 'backward' &&
        firstVisible - (warm.index - this.#pageSize + 1) > threshold &&
        lastVisible <= warm.index
      ) {
        this.#setAnchor(warm);
        return;
      }
      updateAnchorForEdge(lastVisible + centerOffset, 'backward', 0);
      return;
    }
    if (needsForward) {
      const warm = this.#warmAnchor;
      if (
        warm !== null &&
        warm.kind === 'forward' &&
        warm.index + this.#pageSize - 1 - lastVisible > threshold &&
        firstVisible >= warm.index
      ) {
        this.#setAnchor(warm);
        return;
      }
      updateAnchorForEdge(firstVisible - centerOffset, 'forward', 1);
      return;
    }
    // Warm zone: within 2x the trigger distance of an edge, precompute the
    // anchor the next re-anchor would use so the wrapper can pre-materialize
    // its queries. Frozen once set (per direction) so warm queries do not
    // churn with every scroll frame; any real anchor change clears it.
    const warmZone = 2 * threshold;
    const wantsBackwardWarm =
      !this.#atKnownStart(rows) && distanceFromStart <= warmZone;
    const wantsForwardWarm =
      !this.#atKnownEnd(rows) && distanceFromEnd <= warmZone;
    const warmKind = wantsBackwardWarm
      ? 'backward'
      : wantsForwardWarm
        ? 'forward'
        : null;
    if (warmKind === null) {
      this.#setWarmAnchor(null);
      return;
    }
    if (this.#warmAnchor !== null && this.#warmAnchor.kind === warmKind) {
      return;
    }
    const warmTarget =
      warmKind === 'backward'
        ? lastVisible + centerOffset
        : firstVisible - centerOffset;
    const warmIndex = toBoundIndex(
      warmTarget,
      rows.firstRowIndex,
      rows.rowsLength,
    );
    const warmStart = rows.rowAt(warmIndex);
    if (warmStart === undefined && warmKind === 'backward') {
      return;
    }
    this.#setWarmAnchor({
      index: warmIndex + (warmKind === 'forward' ? 1 : 0),
      kind: warmKind,
      startRow: warmStart ?? null,
    } as Anchor<TStartRow>);
  }

  #gestureBusy(): boolean {
    return (
      performance.now() - this.#lastScrollAt < 150 && this.#scrollVelocity > 3
    );
  }

  #atKnownEnd(rows: RowsSnapshot<TRow>): boolean {
    return (
      rows.atEnd ||
      (this.#paging.hasReachedEnd &&
        rows.firstRowIndex + rows.rowsLength >= this.#effectiveEstimatedTotal())
    );
  }

  #atKnownStart(rows: RowsSnapshot<TRow>): boolean {
    return (
      rows.atStart || (this.#paging.hasReachedStart && rows.firstRowIndex <= 0)
    );
  }

  #teleport(targetIndex: number): boolean {
    const estimate = this.#options.estimateStartRowAt;
    if (!estimate) return false;
    const rows = this.#rows;
    const estimatedTotal = this.#effectiveEstimatedTotal();
    const index = Math.max(0, Math.min(Math.floor(targetIndex), estimatedTotal));
    const distance =
      index < rows.firstRowIndex
        ? rows.firstRowIndex - index
        : index - (rows.firstRowIndex + rows.rowsLength - 1);
    if (distance <= this.#pageSize) return false;
    if (index < this.#pageSize) {
      this.#setAnchor(TOP_ANCHOR as Anchor<TStartRow>);
      return true;
    }
    const half = Math.floor(this.#pageSize / 2);
    const nearEnd = index >= estimatedTotal - this.#pageSize;
    if (nearEnd) {
      this.#setAnchor({
        index: estimatedTotal,
        kind: 'backward',
        startRow: null,
      } as Anchor<TStartRow>);
      return true;
    }
    const anchorIndex = Math.max(0, index - half);
    const startRow = estimate(anchorIndex);
    if (startRow === null || startRow === undefined) return false;
    this.#setAnchor({index: anchorIndex, kind: 'forward', startRow});
    return true;
  }

  #recoverEmptyPage(): void {
    const rows = this.#rows;
    if (!this.#isListContextCurrent() || !rows.complete || !rows.rowsEmpty) {
      return;
    }
    const anchor = this.#paging.queryAnchor.anchor;
    if (anchor.kind === 'forward' && anchor.startRow != null) {
      this.#setAnchor({
        index: anchor.index,
        kind: 'backward',
        startRow: anchor.startRow,
      });
      return;
    }
    if (anchor.kind === 'backward') {
      this.#setAnchor(TOP_ANCHOR as Anchor<TStartRow>);
    }
  }

  // ---- persistence -----------------------------------------------------------

  #persistKey(): string {
    const s = this.#paging;
    return `${JSON.stringify(s.queryAnchor.anchor)}:${this.#effectiveEstimatedTotal()}:${s.hasReachedStart}:${s.hasReachedEnd}`;
  }

  // Schedule a persist when persist-relevant state changed since the last
  // schedule (the old effect's dependency semantics; scroll events schedule
  // unconditionally via #evaluate → #schedulePersist).
  #schedulePersistIfChanged(): void {
    const key = this.#persistKey();
    if (key !== this.#lastPersistKey) {
      this.#schedulePersist(key);
    }
  }

  #schedulePersist(key = this.#persistKey()): void {
    const {onScrollStateChange} = this.#options;
    // With no attached scroll element there is no live scroll position to
    // persist. Skip without recording the key, so the persist still fires once
    // the container attaches. Persisting here would write a spurious
    // scrollTop: 0 over a saved position during the window before a
    // lazily-mounted container attaches — the exact value restore is trying to
    // bring back.
    if (!this.#el || !this.#isListContextCurrent() || !onScrollStateChange) {
      return;
    }
    this.#lastPersistKey = key;
    clearTimeout(this.#persistTimer);
    this.#persistTimer = setTimeout(() => {
      this.#persistTimer = undefined;
      this.#writeScrollState();
    }, PERSIST_DEBOUNCE_MS);
  }

  // Persist the current scroll state immediately, cancelling any pending
  // debounced persist. Called when scrolling ends (`scrollend`): a navigation
  // in the debounce window right after the user stops scrolling must not lose
  // the position.
  #persistNow(): void {
    clearTimeout(this.#persistTimer);
    this.#persistTimer = undefined;
    this.#lastPersistKey = this.#persistKey();
    this.#writeScrollState();
  }

  // The single persist write. Reads the live position at call time; skips when
  // detached (the element can go away between schedule and fire) — a write
  // then would clobber the saved position with a spurious scrollTop: 0.
  #writeScrollState(): void {
    const {onScrollStateChange, listContextParams} = this.#options;
    const el = this.#el;
    if (!el || !this.#isListContextCurrent() || !onScrollStateChange) return;
    // A permalink anchor is a navigation intent, not a restorable position:
    // persisting it would restore a hash-era window (or a missing-permalink
    // empty state) after the hash is gone. Keep the last good state instead.
    if (this.#paging.queryAnchor.anchor.kind === 'permalink') return;
    onScrollStateChange({
      anchor: this.#paging.queryAnchor.anchor,
      // The logical committed offset: if a gesture is mid-flight with an owed
      // jump held in the wrapper margin, fold it in so restore lands right.
      scrollTop: this.#scrollOffset(el) + this.#anchorState.pendingJump,
      estimatedTotal: this.#effectiveEstimatedTotal(),
      hasReachedStart: this.#paging.hasReachedStart,
      hasReachedEnd: this.#paging.hasReachedEnd,
      listContextParams,
      ledger: this.#serializeLedger(),
    });
  }

  // Bounded ledger snapshot for persistence: the bank entries nearest the
  // window carry the most restore value (they price the spacers the restored
  // viewport actually sits between); far entries age out first.
  #serializeLedger(): ScrollHistoryState<TStartRow>['ledger'] {
    const rows = this.#rows;
    const {getRowKey} = this.#options;
    const heights: [string, number][] = [];
    const end = rows.firstRowIndex + rows.rowsLength;
    for (let i = rows.firstRowIndex; i < end; i++) {
      const row = rows.rowAt(i);
      if (row === undefined) continue;
      const key = String(getRowKey(row));
      const px = this.#rowHeights.get(key);
      if (px !== undefined) heights.push([key, px]);
    }
    if (
      this.#bankedBefore.size === 0 &&
      this.#bankedAfter.size === 0 &&
      heights.length === 0
    ) {
      return undefined;
    }
    const serialize = (
      bank: Map<string, {px: number; label: number}>,
      keep: 'highest' | 'lowest',
    ) => {
      const entries = [...bank].map(
        ([key, entry]) => [key, entry.px, entry.label] as const,
      );
      entries.sort((a, b) => a[2] - b[2]);
      return keep === 'highest'
        ? entries.slice(-LEDGER_PERSIST_LIMIT)
        : entries.slice(0, LEDGER_PERSIST_LIMIT);
    };
    return {
      before: serialize(this.#bankedBefore, 'highest'),
      after: serialize(this.#bankedAfter, 'lowest'),
      heights,
    };
  }

  // Seed the ledger from a restored state so the very first snapshot prices
  // the spacers with the measured pixels the position was saved against.
  #seedLedger(state: ScrollHistoryState<TStartRow>): void {
    const ledger = state.ledger;
    if (!ledger) return;
    this.#resetBanks();
    for (const [key, px] of ledger.heights) {
      this.#rowHeights.set(key, px);
    }
    for (const [key, px, label] of ledger.before) {
      this.#bankedBefore.set(key, {px, label});
      this.#bankedBeforePx += px;
    }
    for (const [key, px, label] of ledger.after) {
      this.#bankedAfter.set(key, {px, label});
      this.#bankedAfterPx += px;
    }
    this.#ledgerSeeded = true;
  }
}

/**
 * Clamps an index to be within the valid range of rows.
 */
function toBoundIndex(
  targetIndex: number,
  firstRowIndex: number,
  rowsLength: number,
): number {
  if (rowsLength === 0) {
    return firstRowIndex;
  }
  return Math.max(
    firstRowIndex,
    Math.min(firstRowIndex + rowsLength - 1, targetIndex),
  );
}

/**
 * The threshold for loading more rows: once the viewport is within this many
 * rows of a loaded-window edge — i.e. roughly 70% of the way through the
 * window by default — the next page loads. Symmetric for both scroll
 * directions; the fraction is tunable via the nearEdgeFraction option.
 */
function getNearPageEdgeThreshold(pageSize: number, fraction: number | undefined) {
  return Math.ceil(pageSize * (fraction ?? NEAR_EDGE_WINDOW_FRACTION));
}

function endPagingState<TListContextParams, TStartRow>(
  count: number | undefined,
  listContextParams: TListContextParams,
): PagingState<TListContextParams, TStartRow> {
  const total = count ?? NUM_ROWS_FOR_LOADING_SKELETON;
  return {
    estimatedTotal: total,
    hasReachedStart: false,
    hasReachedEnd: false,
    queryAnchor: {
      anchor: {index: total, kind: 'backward', startRow: null},
      listContextParams,
    },
  };
}

function makeEven(n: number) {
  return n % 2 === 0 ? n : n + 1;
}
