import {afterEach, describe, expect, test, vi} from 'vitest';

// The vendored core defers re-anchors behind a velocity-gated cooldown
// (gestureBusy + scheduleReevaluate); tests that page through that cooldown
// opt into fake timers so settle() can drive the deferred evaluations
// deterministically.
const useCooldownTimers = () =>
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
      'Date',
    ],
  });
import {assembleRows, type RowsQueryInputs, type RowsSnapshot} from './rows.ts';
import {VROW_INDEX_ATTR, VROW_KEY_ATTR} from './dom.ts';
import {ZeroVirtualizer, type VirtualizerOptions} from './virtualizer.ts';
import type {Anchor, ScrollHistoryState} from './types.ts';

type TestRow = {id: string};

/**
 * A DOM-attached harness for the imperative side of the core, which the
 * existing unit tests never reach (they all run element-less). It gives the
 * virtualizer a real (happy-dom) scroll container whose geometry the test
 * controls:
 *
 * - `getBoundingClientRect` on the scroller and each row is stubbed from a
 *   layout model (wrapper padding + margin + cumulative row heights −
 *   scrollTop), so visible-row detection, anchoring measurement, and paging
 *   evaluation all see consistent positions.
 * - `scrollTop` is an accessor with browser-style clamping; writes queue a
 *   scroll event that `deliverScroll` hands to the injected offset observer,
 *   mirroring the browser's async scroll event after a programmatic write.
 * - Queries are answered synchronously from an in-memory dataset through the
 *   real `assembleRows`, so the windowing math (including the backward
 *   branch) is exercised, not mocked.
 *
 * `tick()` plays one framework commit: answer the current query inputs, sync
 * the row DOM to the snapshot, run attach + afterDOMUpdate, then deliver any
 * scroll event the core's own writes produced. `settle()` ticks until the
 * anchor stops moving (paging cascades resolve in a few ticks).
 */
function createHarness({
  rowCount,
  rowHeight = 20,
  viewportHeight = 400,
  options = {},
  answer,
}: {
  rowCount: number;
  rowHeight?: number;
  viewportHeight?: number;
  options?: Partial<VirtualizerOptions<unknown, TestRow, TestRow>>;
  /**
   * Wraps the default query answerer, e.g. to emulate the framework wrapper's
   * window retention (its rows latch keeps previously loaded rows alongside a
   * new page, so windows overlap instead of replacing each other).
   */
  answer?: (
    inputs: RowsQueryInputs<TestRow>,
    defaultAnswer: (inputs: RowsQueryInputs<TestRow>) => RowsSnapshot<TestRow>,
  ) => RowsSnapshot<TestRow>;
}) {
  const data: TestRow[] = Array.from({length: rowCount}, (_, i) => ({
    id: `r${i}`,
  }));
  const heights = new Map<string, number>();
  const heightOf = (key: string) => heights.get(key) ?? rowHeight;

  const scroller = document.createElement('div');
  const wrapper = document.createElement('div');
  scroller.appendChild(wrapper);
  document.body.appendChild(scroller);

  const paddingPx = (v: string) => (v ? Number.parseFloat(v) : 0);
  const contentHeight = () =>
    paddingPx(wrapper.style.paddingTop) +
    paddingPx(wrapper.style.marginTop) +
    [...wrapper.children].reduce(
      (sum, c) => sum + heightOf(c.getAttribute(VROW_KEY_ATTR) ?? ''),
      0,
    ) +
    paddingPx(wrapper.style.paddingBottom);

  // scrollTop with browser-style clamping; writes queue a scroll event.
  let scrollTop = 0;
  let scrollPending = false;
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => scrollTop,
    set(v: number) {
      const next = Math.max(0, Math.min(v, contentHeight() - viewportHeight));
      if (next !== scrollTop) {
        scrollTop = next;
        scrollPending = true;
      }
    },
  });
  Object.defineProperty(scroller, 'scrollHeight', {get: contentHeight});

  const rect = (top: number, height: number): DOMRect =>
    ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 300,
      width: 300,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;

  scroller.getBoundingClientRect = () => rect(0, viewportHeight);

  const rowRect = (el: Element): DOMRect => {
    let top =
      -scrollTop +
      paddingPx(wrapper.style.paddingTop) +
      paddingPx(wrapper.style.marginTop);
    for (const child of wrapper.children) {
      const h = heightOf(child.getAttribute(VROW_KEY_ATTR) ?? '');
      if (child === el) return rect(top, h);
      top += h;
    }
    throw new Error('row not in wrapper');
  };

  // The injected observers: rect reports immediately (like a ResizeObserver's
  // initial measurement); the offset callback is delivered by deliverScroll.
  let offsetCb: ((offset: number) => void) | null = null;
  const core = new ZeroVirtualizer<unknown, TestRow, TestRow>({
    estimateSize: () => rowHeight,
    getRowKey: row => row.id,
    listContextParams: 'ctx',
    anchoring: 'native',
    // Pinned so the paging expectations below (page lengths, anchor indices,
    // spaceBefore) stay fixed to a 100-row page rather than tracking the
    // minPageSize default.
    minPageSize: 100,
    observeElementRect: (_instance, cb) => {
      cb({width: 300, height: viewportHeight});
    },
    observeElementOffset: (_instance, cb) => {
      offsetCb = cb;
      return () => {
        offsetCb = null;
      };
    },
    ...options,
  });

  const deliverScroll = () => {
    if (scrollPending) {
      scrollPending = false;
      offsetCb?.(scrollTop);
    }
  };

  // Answer the staged queries from the dataset, Zero-demo style: exclusive
  // .start cursor, backward pages returned closest-row-first.
  const page = (
    start: TestRow | null,
    dir: 'forward' | 'backward',
    limit: number,
  ) => {
    const startIdx = start
      ? data.findIndex(r => r.id === start.id)
      : dir === 'forward'
        ? -1
        : data.length;
    if (dir === 'forward') {
      return data.slice(startIdx + 1, startIdx + 1 + limit);
    }
    return data.slice(Math.max(0, startIdx - limit), startIdx).reverse();
  };

  const defaultAnswer = (inputs: RowsQueryInputs<TestRow>) => {
    const anchor: Anchor<TestRow> = inputs.anchor;
    if (anchor.kind === 'permalink') {
      const singleRow = data.find(r => r.id === anchor.id);
      return assembleRows<TestRow, TestRow>(inputs, {
        singleRow,
        singleComplete: true,
        mainRows: singleRow
          ? page(singleRow, 'backward', inputs.pageSize / 2 + 1)
          : undefined,
        mainComplete: true,
        afterRows: singleRow
          ? page(singleRow, 'forward', inputs.pageSize / 2)
          : undefined,
        afterComplete: true,
      });
    }
    return assembleRows<TestRow, TestRow>(inputs, {
      singleRow: undefined,
      singleComplete: false,
      mainRows: page(anchor.startRow ?? null, anchor.kind, inputs.pageSize + 1),
      mainComplete: true,
      afterRows: undefined,
      afterComplete: false,
    });
  };

  const answerQueries = (inputs: RowsQueryInputs<TestRow>) =>
    answer ? answer(inputs, defaultAnswer) : defaultAnswer(inputs);

  // Sync the row DOM to the snapshot, keyed like a framework would render.
  const syncDOM = () => {
    const snapshot = core.getSnapshot();
    const byKey = new Map<string, Element>();
    for (const child of wrapper.children) {
      byKey.set(child.getAttribute(VROW_KEY_ATTR) ?? '', child);
    }
    const next: Element[] = snapshot.items.map(item => {
      const key = String(item.key);
      let el = byKey.get(key);
      if (!el) {
        el = document.createElement('div');
        el.getBoundingClientRect = () => rowRect(el as Element);
      }
      el.setAttribute(VROW_KEY_ATTR, key);
      el.setAttribute(VROW_INDEX_ATTR, String(item.index));
      return el;
    });
    wrapper.replaceChildren(...next);
    wrapper.style.paddingTop = `${snapshot.spaceBefore}px`;
    wrapper.style.paddingBottom = `${snapshot.spaceAfter}px`;
  };

  const tick = () => {
    core.setRows(answerQueries(core.getQueryInputs()));
    syncDOM();
    core.attach(scroller);
    core.afterDOMUpdate();
    // The browser fires the scroll event for any scrollTop write the update
    // performed (compensation, restore); this is what clears the
    // programmatic-scroll flag.
    deliverScroll();
  };

  // A commit before the scroll container is mounted: rows are staged but the
  // element isn't attached yet (a host that renders its scroll container
  // lazily — e.g. after measuring available space — attaches on a later tick).
  const tickDetached = () => {
    core.setRows(answerQueries(core.getQueryInputs()));
    core.attach(null);
    core.afterDOMUpdate();
  };

  const settle = (maxTicks = 20) => {
    for (let i = 0; i < maxTicks; i++) {
      const before = JSON.stringify(core.getQueryInputs().anchor);
      tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      if (JSON.stringify(core.getQueryInputs().anchor) === before) return;
    }
    throw new Error('paging did not settle');
  };

  const userScroll = (px: number) => {
    scroller.scrollTop = px;
    deliverScroll();
  };

  const visibleIndexes = () =>
    [...wrapper.children]
      .filter(c => {
        const r = rowRect(c);
        return r.bottom > 0 && r.top < viewportHeight;
      })
      .map(c => Number(c.getAttribute(VROW_INDEX_ATTR)));

  return {
    core,
    scroller,
    wrapper,
    tick,
    tickDetached,
    settle,
    userScroll,
    deliverScroll,
    visibleIndexes,
    setRowHeight: (key: string, px: number) => heights.set(key, px),
    rowTop: (key: string) => {
      const el = wrapper.querySelector(`[${VROW_KEY_ATTR}="${key}"]`);
      if (!el) throw new Error(`row ${key} not rendered`);
      return rowRect(el).top;
    },
    destroy: () => {
      core.detach();
      scroller.remove();
    },
  };
}

const harnesses: Array<{destroy: () => void}> = [];
function harness(...args: Parameters<typeof createHarness>) {
  const h = createHarness(...args);
  harnesses.push(h);
  return h;
}
afterEach(() => {
  while (harnesses.length) harnesses.pop()!.destroy();
  vi.useRealTimers();
});

/** [start, end] inclusive. */
const range = (start: number, end: number) =>
  Array.from({length: end - start + 1}, (_, i) => start + i);

describe('paging against a real (fake-geometry) scroll container', () => {
  test('initial load anchors at the top and fills one page', () => {
    const h = harness({rowCount: 500});
    h.settle();

    const snapshot = h.core.getSnapshot();
    expect(snapshot.items[0].index).toBe(0);
    expect(snapshot.items).toHaveLength(100);
    expect(snapshot.items[0].row).toEqual({id: 'r0'});
    expect(snapshot.spaceBefore).toBe(0);
    expect(h.visibleIndexes()).toEqual(range(0, 19));
  });

  test('scrolling near the window end advances the forward anchor', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500});
    h.settle();

    // Rows are 20px in a 400px viewport: scrollTop 1500 shows rows 75-94 of
    // the loaded 0-99 window — 5 rows from the end, within the threshold of
    // 30 (pageSize 100 × nearEdgeFraction 0.3). Paging re-anchors centered on
    // the viewport: firstVisible − centerOffset(40) = 35, loading the window
    // 36-135.
    h.userScroll(1500);
    h.settle();

    const snapshot = h.core.getSnapshot();
    expect(snapshot.items[0].index).toBe(36);
    expect(snapshot.items).toHaveLength(100);
    expect(snapshot.spaceBefore).toBe(36 * 20);
    // The loaded window is contiguous and correctly labeled: item at virtual
    // index i is dataset row i.
    for (const item of snapshot.items) {
      expect(item.row).toEqual({id: `r${item.index}`});
    }
    // The viewport still shows the same rows — paging must not move content.
    expect(h.visibleIndexes()).toEqual(range(75, 94));
  });

  test('scrolling back near the window start pages backward', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500});
    h.settle();
    h.userScroll(1500);
    h.settle();
    expect(h.core.getSnapshot().items[0].index).toBe(36);

    // Scroll up until the first loaded row (36) is well inside the paging
    // threshold (30): the backward branch re-anchors centered on the
    // viewport at lastVisible + centerOffset(40) = 116, loading the window
    // 16-115 (exclusive backward cursor at 116).
    h.userScroll(1140);
    const visibleBefore = h.visibleIndexes();
    expect(visibleBefore).toEqual(range(57, 76));
    h.settle();

    const snapshot = h.core.getSnapshot();
    expect(snapshot.items[0].index).toBe(16);
    expect(snapshot.items).toHaveLength(100);
    expect(snapshot.spaceBefore).toBe(16 * 20);
    for (const item of snapshot.items) {
      expect(item.row).toEqual({id: `r${item.index}`});
    }
    // The visible rows must not move while the window grows upward.
    expect(h.visibleIndexes()).toEqual(visibleBefore);
  });

  test('a far jump into unloaded space below recovers by cascading pages', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    h.settle();
    expect(h.core.getSnapshot().spaceAfter).toBe((500 - 100) * 20);

    // Jump deep into the wrapper padding: no loaded row is visible, so the
    // edge-distance logic has nothing to react to — the recovery branch
    // cascades pages toward the viewport (100-199, 200-299, 300-399), and a
    // final viewport-centered backward fill settles on 259-358.
    h.userScroll(6000);
    h.settle();

    expect(h.visibleIndexes()).toEqual(range(300, 319));
    const snapshot = h.core.getSnapshot();
    expect(snapshot.items[0].index).toBe(259);
    expect(snapshot.items).toHaveLength(100);
    expect(snapshot.spaceBefore).toBe(259 * 20);
    expect(h.scroller.scrollTop).toBe(6000);
    for (const item of snapshot.items) {
      expect(item.row).toEqual({id: `r${item.index}`});
    }
  });

  test('a far jump back to the very top re-anchors at the start', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    h.settle();
    h.userScroll(6000);
    h.settle();
    expect(h.core.getSnapshot().items[0].index).toBe(259);

    h.userScroll(0);
    h.settle();

    const snapshot = h.core.getSnapshot();
    expect(snapshot.items[0].index).toBe(0);
    expect(snapshot.items).toHaveLength(100);
    expect(snapshot.spaceBefore).toBe(0);
    expect(h.visibleIndexes()).toEqual(range(0, 19));
  });
});

describe('manual scroll anchoring against a real (fake-geometry) container', () => {
  test('growth above the anchor row is compensated into scrollTop', () => {
    const h = harness({rowCount: 500, options: {anchoring: 'manual'}});
    h.settle();

    // Establish an anchor mid-list: the topmost visible row (r50 at
    // scrollTop 1000) becomes the reference.
    h.userScroll(1000);
    h.settle();
    const anchorTopBefore = h.rowTop('r50');
    expect(anchorTopBefore).toBe(0);

    // An off-screen loaded row above the viewport grows by 30px (a dynamic
    // row resolving taller). The viewport must not move visually.
    h.setRowHeight('r30', 50);
    h.tick();

    expect(h.scroller.scrollTop).toBe(1030);
    expect(h.rowTop('r50')).toBe(anchorTopBefore);
  });

  test('shrinkage above the anchor row is compensated too', () => {
    const h = harness({rowCount: 500, options: {anchoring: 'manual'}});
    h.settle();
    h.userScroll(1000);
    h.settle();

    h.setRowHeight('r30', 5); // -15px
    h.tick();

    expect(h.scroller.scrollTop).toBe(985);
    expect(h.rowTop('r50')).toBe(0);
  });

  test('growth at scroll offset 0 is revealed, not compensated away', () => {
    const h = harness({rowCount: 500, options: {anchoring: 'manual'}});
    h.settle();
    expect(h.scroller.scrollTop).toBe(0);

    // Per the CSS scroll-anchoring spec, anchoring is suppressed at offset 0:
    // content growing at the top should be revealed (pushed into view), and
    // scrollTop must stay 0.
    h.setRowHeight('r0', 60);
    h.tick();

    expect(h.scroller.scrollTop).toBe(0);
  });

  test('a viewport parked at the bottom is left to stick-to-bottom, not compensated', () => {
    const h = harness({rowCount: 100, options: {anchoring: 'manual', count: 100}});
    h.settle();
    h.userScroll(h.scroller.scrollHeight);
    h.settle();
    const parked = h.scroller.scrollTop;
    expect(h.scroller.scrollHeight - parked - 400).toBeLessThanOrEqual(1);

    // A row above the viewport shrinks (a window slide dropping a tall row,
    // spacer relabeling). Top-row compensation here would fire a programmatic
    // scroll event that stick-to-bottom's measure reads as the user leaving
    // the bottom — the end owns this position, so the core must not write.
    h.setRowHeight('r10', 5);
    h.tick();

    expect(h.scroller.scrollTop).toBe(parked);
  });

  test('an end jump re-bases the anchor at the bottom so a later shrink above is not compensated', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {anchoring: 'manual', count: 500}});
    h.settle();
    h.userScroll(1000);
    h.settle();

    // End rows resolve taller than the estimate, so the landing after a
    // bottom jump grows the content past the jump-time scrollTop and the
    // core's pending end scroll re-asserts the true bottom with a
    // programmatic write.
    for (const i of range(480, 499)) h.setRowHeight(`r${i}`, 40);
    h.userScroll(h.scroller.scrollHeight);
    h.settle();
    const bottom = h.scroller.scrollTop;
    expect(h.scroller.scrollHeight - bottom - 400).toBeLessThanOrEqual(1);

    // A row above the viewport shrinks. The viewport is parked at the bottom,
    // which the end intent owns — the position tracks the new (smaller)
    // bottom exactly once. A stale pre-jump anchor would compensate the
    // shrink AND the end write would re-assert, double-moving the viewport.
    h.setRowHeight('r470', 5);
    h.tick();

    expect(h.scroller.scrollHeight - h.scroller.scrollTop - 400).toBeLessThanOrEqual(1);
    expect(h.scroller.scrollTop).toBe(bottom - 15);
  });

  test('growth below the anchor row does not move the viewport', () => {
    const h = harness({rowCount: 500, options: {anchoring: 'manual'}});
    h.settle();
    h.userScroll(1000);
    h.settle();

    // Content below the reference changing size never needs compensation.
    h.setRowHeight('r80', 200);
    h.tick();

    expect(h.scroller.scrollTop).toBe(1000);
    expect(h.rowTop('r50')).toBe(0);
  });
});

describe('scroll-state restore when the container mounts lazily', () => {
  const savedState = (scrollTop: number): ScrollHistoryState<TestRow> => ({
    anchor: {kind: 'forward', index: 0},
    scrollTop,
    estimatedTotal: 100,
    hasReachedStart: true,
    hasReachedEnd: false,
    listContextParams: 'ctx',
  });

  test('restores the saved scrollTop when the element attaches on a later commit', () => {
    const h = harness({
      rowCount: 100,
      options: {scrollState: savedState(300)},
    });

    // The host renders (and thus attaches) the scroll container only after a
    // couple of commits — e.g. once it has measured available space.
    h.tickDetached();
    h.tickDetached();
    // Nothing to restore against yet: no element, no scroll applied.
    expect(h.scroller.scrollTop).toBe(0);

    // The container mounts and attaches; the restore must now actually run
    // rather than treat the (never-performed) detached restore as done.
    h.settle();
    expect(h.scroller.scrollTop).toBe(300);
  });

  test('does not persist a spurious scrollTop:0 while detached, clobbering the saved position', () => {
    vi.useFakeTimers();
    try {
      const persisted: Array<ScrollHistoryState<TestRow>> = [];
      const h = harness({
        rowCount: 100,
        options: {
          scrollState: savedState(300),
          onScrollStateChange: s =>
            persisted.push(s as ScrollHistoryState<TestRow>),
        },
      });

      h.tickDetached();
      h.tickDetached();
      // Fire any pending persist debounce: nothing should have been written
      // while detached (a write here would be a scrollTop:0 over the saved 300).
      vi.advanceTimersByTime(1000);
      expect(persisted).toEqual([]);

      h.settle();
      vi.advanceTimersByTime(1000);
      // Once attached, the restored position is persisted — and never a
      // spurious 0.
      expect(persisted.length).toBeGreaterThan(0);
      expect(persisted.map(s => s.scrollTop)).not.toContain(0);
      expect(h.scroller.scrollTop).toBe(300);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('permalink scroll', () => {
  test('scrolls the permalink row into view when its row key differs from the permalink id', () => {
    // Deep-link by a human-friendly id (`r120`) while keying rows by something
    // else (`key-r120`) — the common short-id-URL / uuid-key split. The scroll
    // must still land, located via the resolved row's key, not the raw id.
    // nearEdgeFraction 0.1 keeps this geometry away from the paging
    // trigger: at the default 0.3 the permalink landing sits exactly on the
    // re-anchor boundary, and this harness has no native scroll anchoring to
    // compensate the incidental window shift real browsers absorb. The test's
    // subject is permalink key resolution, not edge paging.
    const h = harness({
      rowCount: 300,
      options: {
        permalinkID: 'r120',
        getRowKey: row => `key-${row.id}`,
        nearEdgeFraction: 0.1,
      },
    });
    h.settle();
    const top = h.rowTop('key-r120');

    // The target row is scrolled into view, centered in the viewport (the
    // vendored divergence aims permalinks at the vertical center). Without
    // the fix `findRow` looks up `r120` (the permalink id) against DOM rows
    // keyed `key-r120`, never matches, and the row stays far below the
    // viewport. Viewport 400, row 20 -> centered top = 190.
    expect(top).toBeGreaterThanOrEqual(150);
    expect(top).toBeLessThan(230); // within ~2 rows of center
  });
});

describe('permalink lifecycle', () => {
  const step = (h: ReturnType<typeof harness>, scrollTo: number) => {
    h.userScroll(scrollTo);
    for (let i = 0; i < 3; i++) {
      h.tick();
      vi.advanceTimersByTime(200);
    }
  };

  test('landing clears pending and paging resumes both directions', () => {
    useCooldownTimers();
    const h = harness({rowCount: 300, options: {permalinkID: 'r150'}});
    h.settle();
    const landedFirst = Math.min(...h.visibleIndexes());

    // Scroll up toward the window's start edge: a backward page must land.
    // (Pixel-stability of the scroll position is asserted in-browser by the
    // permalink e2e specs — this harness has no native scroll anchoring to
    // absorb the prepend shift, see the note in the permalink-scroll test.)
    step(h, Math.max(0, h.scroller.scrollTop - 800));
    for (let i = 0; i < 12 && Math.min(...h.visibleIndexes()) > 0; i++) {
      step(h, Math.max(0, h.scroller.scrollTop - 400));
    }
    expect(Math.min(...h.visibleIndexes())).toBeLessThan(landedFirst);

    // And back down past the window's end edge: forward paging is alive too.
    const beforeDownMax = Math.max(...h.visibleIndexes());
    for (let i = 0; i < 12; i++) {
      step(h, h.scroller.scrollTop + 400);
    }
    expect(Math.max(...h.visibleIndexes())).toBeGreaterThan(beforeDownMax);
  });

  test('a relabel after the anchor leaves the permalink does not re-arm', () => {
    useCooldownTimers();
    const h = harness({rowCount: 300, options: {permalinkID: 'r150'}});
    h.settle();

    // Jump to the very top: paging re-anchors at the start (the anchor is no
    // longer a permalink), which historically re-armed the pending scroll
    // against a target that left the window — latching paging dead.
    step(h, 0);
    for (let i = 0; i < 6; i++) {
      h.tick();
      vi.advanceTimersByTime(200);
    }
    expect(Math.min(...h.visibleIndexes())).toBeLessThanOrEqual(1);

    for (let i = 0; i < 16; i++) {
      step(h, h.scroller.scrollTop + 400);
    }
    expect(Math.max(...h.visibleIndexes())).toBeGreaterThan(60);
  });

  test('a live count change after landing does not re-arm or strand the viewport', () => {
    useCooldownTimers();
    const options = {permalinkID: 'r150', count: 300};
    const h = harness({rowCount: 300, options});
    h.settle();

    h.core.setOptions({
      estimateSize: () => 20,
      getRowKey: (row: {id: string}) => row.id,
      listContextParams: 'ctx',
      anchoring: 'native',
      minPageSize: 100,
      observeElementRect: () => () => {},
      observeElementOffset: () => () => {},
      ...options,
      count: 301,
    });
    const parked = h.scroller.scrollTop;
    for (let i = 0; i < 6; i++) {
      h.tick();
      vi.advanceTimersByTime(200);
    }
    expect(Math.abs(h.scroller.scrollTop - parked)).toBeLessThan(40);

    for (let i = 0; i < 12; i++) {
      step(h, h.scroller.scrollTop + 400);
    }
    expect(h.visibleIndexes().length).toBeGreaterThan(0);
    expect(Math.max(...h.visibleIndexes())).toBeGreaterThan(160);
  });

  test('the window renders only once the single and both halves are complete', () => {
    let stage = 0;
    const h = harness({
      rowCount: 300,
      options: {permalinkID: 'r150'},
      answer: (inputs, defaultAnswer) => {
        const full = defaultAnswer(inputs);
        if (inputs.anchor.kind !== 'permalink' || stage >= 3) return full;
        const partial = assembleRows<TestRow, TestRow>(inputs, {
          singleRow: {id: 'r150'},
          singleComplete: true,
          mainRows: Array.from({length: stage * 8}, (_, i) => ({
            id: `r${149 - i}`,
          })),
          mainComplete: false,
          afterRows: Array.from({length: stage * 8}, (_, i) => ({
            id: `r${151 + i}`,
          })),
          afterComplete: false,
        });
        return partial;
      },
    });

    const heights: number[] = [];
    for (stage = 0; stage < 3; stage++) {
      h.tick();
      expect(h.core.getSnapshot().items.length).toBe(0);
      heights.push(h.scroller.scrollHeight);
    }
    expect(new Set(heights).size).toBe(1);

    h.settle();
    expect(h.core.getSnapshot().items.length).toBeGreaterThan(90);
    expect(h.visibleIndexes().length).toBeGreaterThan(0);
  });

  test('count is ignored under a permalink and re-engages after the start re-base', () => {
    useCooldownTimers();
    const h = harness({
      rowCount: 300,
      options: {permalinkID: 'r150', count: 300},
    });
    h.settle();
    expect(h.core.getSnapshot().estimatedTotal).toBeLessThan(200);

    step(h, 0);
    for (let i = 0; i < 8; i++) {
      h.tick();
      vi.advanceTimersByTime(200);
    }
    expect(Math.min(...h.visibleIndexes())).toBeLessThanOrEqual(1);
    expect(h.core.getSnapshot().estimatedTotal).toBe(300);
  });

  test('pageSize does not ratchet while the anchor is a permalink', () => {
    useCooldownTimers();
    const h = harness({
      rowCount: 600,
      viewportHeight: 700,
      options: {permalinkID: 'r300'},
    });
    h.settle();
    expect(h.core.getQueryInputs().pageSize).toBe(100);

    step(h, 0);
    for (let i = 0; i < 8; i++) {
      h.tick();
      vi.advanceTimersByTime(200);
    }
    expect(h.core.getQueryInputs().pageSize).toBeGreaterThan(100);
  });
});

describe('persist timing', () => {
  test('persists immediately on scrollend, before the debounce, so a fast navigation keeps the position', () => {
    const persisted: Array<ScrollHistoryState<TestRow>> = [];
    const h = harness({
      rowCount: 100,
      options: {
        onScrollStateChange: s =>
          persisted.push(s as ScrollHistoryState<TestRow>),
      },
    });
    h.settle();
    persisted.length = 0;

    // Scroll, then the browser signals scrolling ended — without any debounce
    // time elapsing. The position must already be persisted, so navigating
    // away right now (e.g. clicking a row) doesn't lose it.
    h.userScroll(300);
    h.scroller.dispatchEvent(new Event('scrollend'));

    expect(persisted.length).toBeGreaterThan(0);
    expect(persisted.at(-1)!.scrollTop).toBe(300);
  });
});

describe('no-op re-anchor does not spin the render loop', () => {
  test('loaded rows entirely below the viewport at scroll-top stay put (window list under other page content)', () => {
    // Fully loaded, at rest, anchored at the top.
    const h = harness({rowCount: 5});
    h.settle();
    expect(h.core.getSnapshot().complete).toBe(true);

    // Simulate other page content above the list (e.g. zbugs' issue detail
    // above the window-scrolled comments): every rendered row now sits below
    // the viewport, and the page is scrolled to the very top (offset 0).
    h.wrapper.style.marginTop = '1000px';

    // Each commit runs afterDOMUpdate → #evaluatePaging, which finds no row in
    // the viewport and re-selects the top anchor. That anchor is already the
    // current one, so it must be a no-op: before the fix it bumped the version
    // and notified on every commit, which the React binding turns into an
    // infinite re-render ("Maximum update depth exceeded").
    let notifies = 0;
    const unsub = h.core.subscribe(() => notifies++);
    h.core.afterDOMUpdate();
    h.core.afterDOMUpdate();
    h.core.afterDOMUpdate();
    unsub();

    expect(notifies).toBe(0);
  });
});

describe('native-mode residual anchoring', () => {
  // The harness has no native scroll anchoring (happy-dom), which mirrors the
  // real failure: the browser's anchor resets when a window replacement
  // recreates row elements, and never exists while the viewport parks inside
  // a spacer — so any compensation observed here comes from the core's
  // residual pass.
  test('a backward re-center with estimate error does not move visible rows', () => {
    useCooldownTimers();
    // Real rows measure 13px against a 20px estimate — the mixed-height-feed
    // regression: every prepended page corrects the space estimate by -35%.
    const h = harness({rowCount: 500, options: {count: 500}});
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 13);
    h.settle();
    h.userScroll(6000);
    h.settle();

    const windowStart = h.core.getSnapshot().items[0].index;
    expect(windowStart).toBeGreaterThan(100);

    // Park with the viewport just inside the window's start edge, within the
    // paging threshold, so the next evaluation re-centers backward while the
    // currently visible rows stay in the new window.
    const nearStartTop = h.rowTop(`r${windowStart}`);
    h.userScroll(h.scroller.scrollTop + nearStartTop + 13 * 5);
    const visibleBefore = new Map<string, number>();
    for (const index of h.visibleIndexes()) {
      visibleBefore.set(`r${index}`, h.rowTop(`r${index}`));
    }
    expect(visibleBefore.size).toBeGreaterThan(0);

    h.settle();

    // The prepended page replaced 20px-estimated space with 13px real rows —
    // without same-commit compensation the retained visible rows sweep up by
    // the accumulated error. They must not move.
    for (const [key, topBefore] of visibleBefore) {
      expect(Math.abs(h.rowTop(key) - topBefore)).toBeLessThanOrEqual(0.5);
    }
  });

  test('rows landing under a viewport parked in the before-spacer adopt a pin without moving the scroll position mid-cascade', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 13);
    h.settle();
    h.userScroll(6000);
    h.settle();

    // Jump up into the before-spacer: no loaded row is visible, and the
    // backward cascade walks pages toward the viewport with full window
    // replacement each step — nothing visible exists to pin, so the scroll
    // position itself must hold still (the estimate-space park) until rows
    // arrive.
    const {spaceBefore} = h.core.getSnapshot();
    const parked = Math.floor(spaceBefore * 0.35);
    h.userScroll(parked);

    const jumps: string[] = [];
    for (let i = 0; i < 30; i++) {
      const before = new Map<string, number>();
      for (const index of h.visibleIndexes()) {
        before.set(`r${index}`, h.rowTop(`r${index}`));
      }
      const anchorBefore = JSON.stringify(h.core.getQueryInputs().anchor);
      h.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      for (const [key, topBefore] of before) {
        const el = h.wrapper.querySelector(`[${VROW_KEY_ATTR}="${key}"]`);
        if (!el) {
          jumps.push(`${key} destroyed while visible`);
          continue;
        }
        const topAfter = h.rowTop(key);
        if (Math.abs(topAfter - topBefore) > 0.5) {
          jumps.push(`${key}: ${topBefore} -> ${topAfter}`);
        }
      }
      if (JSON.stringify(h.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    expect(jumps).toEqual([]);
    expect(h.visibleIndexes().length).toBeGreaterThan(0);
  });

  test('a far jump to the estimated bottom lands at the true bottom after heavy rows measure', () => {
    useCooldownTimers();
    // The DM shape: uniform 20px estimate, but the tail rows measure 40px —
    // a one-shot scrollTop=scrollHeight jump aims at estimate-space geometry
    // that grows once the landing measures, stranding the viewport far above
    // the real bottom unless the end-jump intent is re-asserted.
    const h = harness({rowCount: 300, options: {count: 300, anchoring: 'manual'}});
    for (let i = 200; i < 300; i++) h.setRowHeight(`r${i}`, 40);
    h.settle();

    h.userScroll(h.scroller.scrollHeight);
    h.settle();

    const gap = h.scroller.scrollHeight - h.scroller.scrollTop - 400;
    expect(gap).toBeLessThanOrEqual(1);
    expect(h.core.getSnapshot().items.at(-1)?.index).toBe(299);
  });

  test('a collapsed window-edge row is never adopted as the anchor, so its growth is compensated', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    h.settle();
    h.userScroll(1500);
    h.settle();
    const windowStart = h.core.getSnapshot().items[0].index;

    // The window's first row collapses to zero height (a stitch wrapper whose
    // detail hasn't loaded) and sits just inside the viewport top with only
    // spacer above it. Anchoring must skip it for the first real row below —
    // a zero-height reference's top edge never moves, so pinning it would let
    // the visible rows below sweep down uncompensated when it grows.
    h.setRowHeight(`r${windowStart}`, 0);
    h.tick();
    h.userScroll(windowStart * 20 - 1);
    h.tick();
    const referenceTop = h.rowTop(`r${windowStart + 1}`);

    h.setRowHeight(`r${windowStart}`, 222);
    h.tick();

    expect(h.rowTop(`r${windowStart + 1}`)).toBe(referenceTop);
  });

  test('content changing below a parked viewport leaves scrollTop untouched', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    h.settle();
    h.userScroll(1000);
    h.settle();
    const parked = h.scroller.scrollTop;
    expect(h.visibleIndexes().length).toBeGreaterThan(0);

    // A row far below the viewport grows (the wscgate shape: replies
    // appending at the known end while a watcher parks mid-history). Nothing
    // above or inside the viewport changed, so the residual pass must not
    // write.
    h.setRowHeight('r95', 200);
    h.tick();

    expect(h.scroller.scrollTop).toBe(parked);
  });

  test('estimate drift at a far-below retained anchor does not move a parked scroll position', () => {
    useCooldownTimers();
    // Emulate the framework wrapper's rows latch: previously loaded rows are
    // retained alongside each new page, so windows overlap and the anchor row
    // survives a backward page landing far below the parked viewport.
    const retention = {enabled: false, first: -1, end: -1};
    const h = harness({
      rowCount: 500,
      options: {count: 500},
      answer: (inputs, defaultAnswer) => {
        const snapshot = defaultAnswer(inputs);
        if (!retention.enabled || snapshot.rowsEmpty) return snapshot;
        const snapEnd = snapshot.firstRowIndex + snapshot.rowsLength;
        if (retention.first === -1) {
          retention.first = snapshot.firstRowIndex;
          retention.end = snapEnd;
        } else {
          retention.first = Math.min(retention.first, snapshot.firstRowIndex);
          retention.end = Math.max(retention.end, snapEnd);
        }
        const {first, end} = retention;
        return {
          ...snapshot,
          firstRowIndex: first,
          rowsLength: end - first,
          rowAt: (index: number) =>
            index >= first && index < end ? {id: `r${index}`} : undefined,
        };
      },
    });
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 13);
    h.settle();
    h.userScroll(6000);
    h.settle();

    const windowStart = h.core.getSnapshot().items[0].index;
    expect(windowStart).toBeGreaterThan(100);
    retention.enabled = true;

    // Park fully inside the before-spacer, several viewports above the
    // window's first row: only spacer pixels are visible, and the adopted
    // anchor (the window's first row) stays outside the near band even after
    // the landing's estimate drift. The backward page that lands replaces
    // 20px-estimated space with 13px real rows — that drift is invisible from
    // here, so the parked scroll position must hold instead of being yanked
    // to chase the far anchor.
    const anchorGapPx = 3000;
    h.userScroll(h.scroller.scrollTop + h.rowTop(`r${windowStart}`) - anchorGapPx);
    const parked = h.scroller.scrollTop;
    expect(h.visibleIndexes()).toEqual([]);

    h.tick();
    if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
    h.tick();
    const merged = h.core.getSnapshot();
    expect(merged.items[0].index).toBeLessThan(windowStart);

    expect(h.scroller.scrollTop).toBe(parked);
  });
});

describe('measured-height ledger', () => {
  // Estimate 20 vs real 50 is the post-view shape (137 vs ~350): without a
  // ledger every window slide re-prices evicted measured rows at the
  // estimate, shifting all content below by 30px per evicted row.
  const contentOffset = (h: ReturnType<typeof harness>, key: string) =>
    h.scroller.scrollTop + h.rowTop(key);

  test('parking deep in the after-spacer settles without a single scroll write', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();

    const parked = Math.floor(h.scroller.scrollHeight * 0.5);
    h.userScroll(parked);

    const writes: string[] = [];
    let shrink = 0;
    let lastSh = h.scroller.scrollHeight;
    for (let i = 0; i < 30; i++) {
      const anchorBefore = JSON.stringify(h.core.getQueryInputs().anchor);
      h.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      if (h.scroller.scrollTop !== parked) {
        writes.push(`tick ${i}: ${parked} -> ${h.scroller.scrollTop}`);
        break;
      }
      if (h.scroller.scrollHeight < lastSh) {
        shrink = Math.max(shrink, lastSh - h.scroller.scrollHeight);
      }
      lastSh = h.scroller.scrollHeight;
      if (JSON.stringify(h.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    expect(writes).toEqual([]);
    expect(shrink).toBe(0);
    expect(h.visibleIndexes().length).toBeGreaterThan(0);
  });

  test('a forward slide banks evicted heights so retained content keeps its position', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(4600);
    h.settle();

    const visible = h.visibleIndexes();
    expect(visible.length).toBeGreaterThan(0);
    expect(h.core.getSnapshot().items[0].index).toBeGreaterThan(0);
    const offsetsBefore = new Map(
      visible.map(i => [`r${i}`, contentOffset(h, `r${i}`)]),
    );
    const parked = h.scroller.scrollTop;

    h.tick();
    if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
    h.tick();

    expect(h.scroller.scrollTop).toBe(parked);
    for (const [key, before] of offsetsBefore) {
      expect(Math.abs(contentOffset(h, key) - before)).toBeLessThanOrEqual(0.5);
    }
  });

  // The wrapper's rows latch retains previously loaded rows alongside each
  // new page, so real windows overlap and slide instead of replacing each
  // other (the witness trace: [91..140] -> [106..155]). Emulate that with a
  // bounded union so slides genuinely evict from the far edge.
  const boundedRetention = () => {
    const held = {first: -1, end: -1};
    return (
      inputs: RowsQueryInputs<TestRow>,
      defaultAnswer: (
        inputs: RowsQueryInputs<TestRow>,
      ) => RowsSnapshot<TestRow>,
    ): RowsSnapshot<TestRow> => {
      const snapshot = defaultAnswer(inputs);
      if (snapshot.rowsEmpty) return snapshot;
      const snapEnd = snapshot.firstRowIndex + snapshot.rowsLength;
      if (held.first === -1) {
        held.first = snapshot.firstRowIndex;
        held.end = snapEnd;
      } else {
        held.first = Math.min(held.first, snapshot.firstRowIndex);
        held.end = Math.max(held.end, snapEnd);
      }
      const limit = 150;
      if (held.end - held.first > limit) {
        const freshNearEnd =
          snapshot.firstRowIndex - held.first > held.end - snapEnd;
        if (freshNearEnd) {
          held.first = held.end - limit;
        } else {
          held.end = held.first + limit;
        }
      }
      const {first, end} = held;
      return {
        ...snapshot,
        firstRowIndex: first,
        rowsLength: end - first,
        atStart: first === 0,
        rowAt: (index: number) =>
          index >= first && index < end ? {id: `r${index}`} : undefined,
      };
    };
  };

  test('sliding back over banked rows restores their pixels without a scroll write', () => {
    useCooldownTimers();
    const h = harness({
      rowCount: 500,
      options: {count: 500},
      answer: boundedRetention(),
    });
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(8000);
    h.settle();
    const deepStart = h.core.getSnapshot().items[0].index;
    expect(deepStart).toBeGreaterThan(0);

    const target = 600;
    h.userScroll(target);
    for (let i = 0; i < 30; i++) {
      const anchorBefore = JSON.stringify(h.core.getQueryInputs().anchor);
      h.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      expect(h.scroller.scrollTop).toBe(target);
      if (JSON.stringify(h.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    const visible = h.visibleIndexes();
    expect(visible.length).toBeGreaterThan(0);
    for (const index of visible) {
      expect(Math.abs(contentOffset(h, `r${index}`) - index * 50)).toBeLessThanOrEqual(0.5);
    }
  });

  test('a drifted count clamps to the proven end instead of relabeling into phantom space', () => {
    useCooldownTimers();
    // The post-view shape: eventCount says 300 while only 213 rows exist
    // (filtered/removed events), and estimateStartRowAt enables real
    // teleports. Parking deep must neither yank nor keep phantom extent
    // after the end is proven.
    const h = harness({
      rowCount: 213,
      options: {
        count: 300,
        estimateStartRowAt: (index: number) => ({id: `r${Math.min(index, 212)}`}),
      },
    });
    for (let i = 0; i < 213; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();

    const parked = Math.floor(h.scroller.scrollHeight * 0.9);
    h.userScroll(parked);
    // scrollTop may legitimately adjust while never-measured rows above the
    // viewport materialize at their real height (anchoring keeps the visible
    // content pinned — the browser's native anchoring does the same). The
    // user-facing invariant is that visible rows do not move on screen.
    const visibleKeyTops = () => {
      const tops = new Map<string, number>();
      for (const child of h.wrapper.children) {
        const key = child.getAttribute(VROW_KEY_ATTR);
        if (key === null) continue;
        const top = h.rowTop(key);
        if (top > -400 && top < 400) tops.set(key, top);
      }
      return tops;
    };
    const jumps: string[] = [];
    for (let i = 0; i < 40; i++) {
      const before = visibleKeyTops();
      const anchorBefore = JSON.stringify(h.core.getQueryInputs().anchor);
      h.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      for (const [key, topBefore] of before) {
        const el = h.wrapper.querySelector(`[${VROW_KEY_ATTR}="${key}"]`);
        if (!el) continue;
        const topAfter = h.rowTop(key);
        if (Math.abs(topAfter - topBefore) > 0.5) {
          jumps.push(`tick ${i}: ${key} ${topBefore} -> ${topAfter}`);
        }
      }
      if (JSON.stringify(h.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    expect(jumps).toEqual([]);
    expect(h.visibleIndexes().length).toBeGreaterThan(0);
  });

  test('a permalink near the proven end settles without a commit loop', () => {
    useCooldownTimers();
    // Drifted count (300 claimed, 213 real) with a target whose forward half
    // reaches the true end: the atEnd re-base marks the window absolute and
    // bumps the version ONCE. A reset of that flag on every commit turns the
    // bump into notify -> commit -> bump — a renderer-wedging microtask loop.
    const h = harness({
      rowCount: 213,
      options: {count: 300, permalinkID: 'r200'},
    });
    h.settle();
    h.tick();

    // Repeated commits with no new data must not re-notify: the bugged reset
    // re-armed the estimated re-base every pass, whose version bump kept the
    // wrapper's notify pump spinning.
    let notifications = 0;
    const unsubscribe = h.core.subscribe(() => notifications++);
    h.core.afterDOMUpdate();
    h.core.afterDOMUpdate();
    unsubscribe();
    expect(notifications).toBe(0);
    expect(h.wrapper.querySelector(`[${VROW_KEY_ATTR}="r200"]`)).not.toBeNull();
  });

  test('a permalink near the start engages count once the start edge proves the labels', () => {
    useCooldownTimers();
    const h = harness({
      rowCount: 1000,
      options: {count: 1000, permalinkID: 'r30'},
    });
    h.settle();
    h.tick();

    const target = h.wrapper.querySelector(`[${VROW_KEY_ATTR}="r30"]`);
    expect(target).not.toBeNull();
    expect(Number(target?.getAttribute(VROW_INDEX_ATTR))).toBe(30);
    expect(h.scroller.scrollHeight).toBeGreaterThan(900 * 20);
  });

  test('a permalink window re-bases into estimated absolute space so count sizes the scrollbar', () => {
    useCooldownTimers();
    const h = harness({
      rowCount: 1000,
      options: {
        count: 1000,
        permalinkID: 'r500',
        estimateRowIndex: (row: TestRow) => Number(row.id.slice(1)),
      },
    });
    h.settle();

    const target = h.wrapper.querySelector(`[${VROW_KEY_ATTR}="r500"]`);
    expect(target).not.toBeNull();
    expect(Number(target?.getAttribute(VROW_INDEX_ATTR))).toBe(500);
    expect(h.scroller.scrollHeight).toBeGreaterThan(900 * 20);
  });

  test('a banked row edited while offscreen reconciles on revisit without moving visible content', () => {
    useCooldownTimers();
    const h = harness({rowCount: 500, options: {count: 500}});
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(8000);
    h.settle();
    const deepStart = h.core.getSnapshot().items[0].index;
    expect(deepStart).toBeGreaterThan(2);

    h.setRowHeight('r1', 90);

    h.userScroll(0);
    for (let i = 0; i < 30; i++) {
      const anchorBefore = JSON.stringify(h.core.getQueryInputs().anchor);
      h.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      if (JSON.stringify(h.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    expect(h.scroller.scrollTop).toBe(0);
    expect(h.core.getSnapshot().items[0].index).toBe(0);
    expect(h.rowTop('r0')).toBe(0);
    expect(h.rowTop('r2')).toBe(50 + 90);
  });
});

describe('end-anchored mount', () => {
  test('the initial landing fires on an incomplete window and paints bottomed', () => {
    useCooldownTimers();
    let complete = false;
    const h = harness({
      rowCount: 300,
      options: {count: 300, initialAnchor: 'end'},
      answer: (inputs, defaultAnswer) => {
        const full = defaultAnswer(inputs);
        return complete ? full : {...full, complete: false};
      },
    });
    for (let i = 0; i < 300; i++) h.setRowHeight(`r${i}`, 50);

    // First commit: rows land from the (incomplete) client cache. The
    // landing must fire in the same commit — the write happens pre-paint in
    // afterDOMUpdate — so the first painted frame is already bottomed
    // instead of parked on the top spacer awaiting the server round trip.
    h.tick();
    expect(h.scroller.scrollTop).toBeGreaterThan(0);

    complete = true;
    h.settle();
    expect(h.scroller.scrollTop).toBe(h.scroller.scrollHeight - 400);
  });

  test('measurement growth during the incomplete window stays pinned to the bottom', () => {
    useCooldownTimers();
    let complete = false;
    const h = harness({
      rowCount: 300,
      options: {count: 300, initialAnchor: 'end'},
      answer: (inputs, defaultAnswer) => {
        const full = defaultAnswer(inputs);
        return complete ? full : {...full, complete: false};
      },
    });
    for (let i = 0; i < 300; i++) h.setRowHeight(`r${i}`, 50);

    h.tick();
    const atBottom = () =>
      h.scroller.scrollTop >= h.scroller.scrollHeight - 400 - 1;
    expect(atBottom()).toBe(true);

    // Heavy rows measure while the server round trip is still in flight -
    // an image landing grows a visible row far past the stick slack. The
    // armed end anchor must re-pin the bottom in the very next commit.
    for (const px of [450, 700]) {
      h.setRowHeight('r299', px);
      h.tick();
      expect(atBottom()).toBe(true);
    }

    // Quiet commits before completeness must NOT disarm the pin: growth can
    // resume, and the next burst still needs re-pinning.
    h.tick();
    h.setRowHeight('r298', 500);
    h.tick();
    expect(atBottom()).toBe(true);

    complete = true;
    h.settle();
    expect(atBottom()).toBe(true);

    // Once a complete-window write no-ops, the pin is disarmed: the user
    // owns the position again.
    h.userScroll(h.scroller.scrollTop - 2000);
    const parked = h.scroller.scrollTop;
    h.tick();
    expect(h.scroller.scrollTop).toBe(parked);
  });
});

describe('ledger persistence', () => {
  test('a restored ledger reproduces exact geometry with no scroll write', () => {
    useCooldownTimers();
    const states: ScrollHistoryState<TestRow>[] = [];
    const h = harness({
      rowCount: 500,
      options: {
        count: 500,
        onScrollStateChange: state => states.push(state),
      },
    });
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(4600);
    h.settle();
    h.tick();
    vi.advanceTimersByTime(300);

    const saved = states.at(-1);
    expect(saved?.ledger).toBeDefined();
    expect(saved?.ledger?.heights.length).toBeGreaterThan(0);
    const savedScrollTop = saved?.scrollTop ?? 0;
    const savedScrollHeight = h.scroller.scrollHeight;
    h.destroy();

    const restored = harness({
      rowCount: 500,
      options: {count: 500, scrollState: saved},
    });
    for (let i = 0; i < 500; i++) restored.setRowHeight(`r${i}`, 50);
    restored.tick();

    expect(restored.scroller.scrollTop).toBe(savedScrollTop);
    expect(restored.scroller.scrollHeight).toBe(savedScrollHeight);

    const writes: string[] = [];
    for (let i = 0; i < 20; i++) {
      const anchorBefore = JSON.stringify(restored.core.getQueryInputs().anchor);
      restored.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      if (restored.scroller.scrollTop !== savedScrollTop) {
        writes.push(`tick ${i}: ${savedScrollTop} -> ${restored.scroller.scrollTop}`);
        break;
      }
      if (JSON.stringify(restored.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }
    expect(writes).toEqual([]);
    expect(restored.scroller.scrollHeight).toBe(savedScrollHeight);
  });

  test('a stale restored entry heals by re-measure on revisit', () => {
    useCooldownTimers();
    const states: ScrollHistoryState<TestRow>[] = [];
    const h = harness({
      rowCount: 500,
      options: {count: 500, onScrollStateChange: state => states.push(state)},
    });
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(4600);
    h.settle();
    h.tick();
    vi.advanceTimersByTime(300);
    const saved = states.at(-1);
    expect(saved?.ledger).toBeDefined();
    h.destroy();

    // The banked rows were edited while away: their real pitch is now 90.
    const restored = harness({
      rowCount: 500,
      options: {count: 500, scrollState: saved},
    });
    for (let i = 0; i < 500; i++) restored.setRowHeight(`r${i}`, 90);
    restored.tick();

    restored.userScroll(0);
    for (let i = 0; i < 30; i++) {
      const anchorBefore = JSON.stringify(restored.core.getQueryInputs().anchor);
      restored.tick();
      if (vi.isFakeTimers()) vi.advanceTimersByTime(200);
      if (JSON.stringify(restored.core.getQueryInputs().anchor) === anchorBefore) {
        break;
      }
    }

    expect(restored.core.getSnapshot().items[0].index).toBe(0);
    expect(restored.rowTop('r0')).toBe(0);
    expect(restored.rowTop('r2')).toBe(180);
  });

  test('a list-context change after a seeded restore drops the stale banks', () => {
    useCooldownTimers();
    const states: ScrollHistoryState<TestRow>[] = [];
    const h = harness({
      rowCount: 500,
      options: {count: 500, onScrollStateChange: state => states.push(state)},
    });
    for (let i = 0; i < 500; i++) h.setRowHeight(`r${i}`, 50);
    h.settle();
    h.userScroll(4600);
    h.settle();
    h.userScroll(2500);
    h.settle();
    h.tick();
    vi.advanceTimersByTime(300);
    const saved = states.at(-1);
    expect(saved?.ledger?.after.length).toBeGreaterThan(0);
    h.destroy();

    // Restore seeds the banks; the first setRows consumes the seeded flag
    // during render and afterDOMUpdate re-seeds it — the race under test.
    let ctx2Loading = false;
    const restored = harness({
      rowCount: 500,
      options: {count: 500, scrollState: saved},
      answer: (inputs, defaultAnswer) => {
        if (ctx2Loading) {
          ctx2Loading = false;
          return assembleRows<TestRow, TestRow>(inputs, {
            singleRow: undefined,
            singleComplete: false,
            mainRows: [],
            mainComplete: false,
            afterRows: undefined,
            afterComplete: false,
          });
        }
        return defaultAnswer(inputs);
      },
    });
    for (let i = 0; i < 500; i++) restored.setRowHeight(`r${i}`, 50);
    restored.tick();

    // Sort/filter change: the saved state is keyed to the old context, so the
    // reset path must drop the seeded banks instead of letting the re-armed
    // flag carry them into the new context through the loading round trip.
    restored.core.setOptions({
      estimateSize: () => 20,
      getRowKey: (row: {id: string}) => row.id,
      listContextParams: 'ctx2',
      anchoring: 'native',
      minPageSize: 100,
      observeElementRect: () => () => {},
      observeElementOffset: () => () => {},
      count: 500,
      scrollState: saved,
    });
    ctx2Loading = true;
    restored.tick();
    restored.tick();

    const snapshot = restored.core.getSnapshot();
    expect(snapshot.items[0]?.index).toBe(0);
    expect(snapshot.spaceAfter).toBe((500 - snapshot.items.length) * 20);
  });
});

describe('below-viewport window at the start of the list', () => {
  test('scrolling while the loaded rows sit below the viewport does not empty them', () => {
    // Fully-loaded-from-the-top list, complete and at the start.
    const h = harness({rowCount: 300});
    h.settle();
    expect(h.core.getSnapshot().items.length).toBeGreaterThan(0);

    // Other page content above the list: every loaded row renders below the
    // viewport (a window-scrolled list under a tall header/detail).
    h.wrapper.style.marginTop = '1000px';

    // The user scrolls down through that content — offset > 0, but the rows are
    // still below the viewport. #evaluatePaging must NOT page backward from the
    // start (there is nothing before row 0; that page is empty and would clear
    // the list). The loaded top-of-list rows must survive.
    h.userScroll(150);
    h.settle();
    expect(h.core.getSnapshot().items.length).toBeGreaterThan(0);
  });
});
