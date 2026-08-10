import {afterEach, describe, expect, test, vi} from 'vitest';
import {createStickToBottom} from './stick-to-bottom.ts';

// Drives the controller's scroll classification directly: a stubbed scroller
// whose geometry the test mutates, with manual scroll-event dispatch standing
// in for the browser's async delivery (the delay that lets content growth
// race an event). The ResizeObserver side (repin) is exercised through the
// captured callback.
function createScroller({
  contentHeight,
  viewportHeight = 400,
}: {
  contentHeight: number;
  viewportHeight?: number;
}) {
  const scroller = document.createElement('div');
  const content = document.createElement('div');
  scroller.appendChild(content);
  document.body.appendChild(scroller);

  const geo = {scrollTop: 0, scrollHeight: contentHeight};
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => geo.scrollTop,
    set(v: number) {
      geo.scrollTop = Math.max(
        0,
        Math.min(v, geo.scrollHeight - viewportHeight),
      );
    },
  });
  Object.defineProperty(scroller, 'scrollHeight', {get: () => geo.scrollHeight});
  Object.defineProperty(scroller, 'clientHeight', {get: () => viewportHeight});

  const resizeCallbacks: Array<() => void> = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    },
  );

  const controller = createStickToBottom(
    () => scroller,
    () => content,
  );
  controller.ensure();

  return {
    scroller,
    controller,
    grow(px: number) {
      geo.scrollHeight += px;
    },
    shrink(px: number) {
      geo.scrollHeight -= px;
      // The browser clamps a scrollTop past the new maximum and fires a
      // scroll event for the movement.
      geo.scrollTop = Math.min(geo.scrollTop, geo.scrollHeight - viewportHeight);
    },
    fireScroll() {
      scroller.dispatchEvent(new Event('scroll'));
    },
    fireResize() {
      for (const cb of resizeCallbacks) cb();
    },
    atBottom() {
      return geo.scrollTop + viewportHeight >= geo.scrollHeight - 1;
    },
    destroy() {
      controller.detach();
      scroller.remove();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('stick-to-bottom scroll classification', () => {
  test('growth while stuck repins instead of unsticking', () => {
    const h = createScroller({contentHeight: 2000});
    h.scroller.scrollTop = 99_999;
    h.fireScroll();
    expect(h.atBottom()).toBe(true);

    // An image lands: content grows far past the slack with no user
    // movement. Both the resize path and a raced scroll event must hold the
    // bottom.
    h.grow(450);
    h.fireResize();
    expect(h.atBottom()).toBe(true);

    h.grow(700);
    h.fireScroll();
    expect(h.atBottom()).toBe(true);
    h.destroy();
  });

  test('an upward user scroll unsticks, and later growth stays put', () => {
    const h = createScroller({contentHeight: 2000});
    h.scroller.scrollTop = 99_999;
    h.fireScroll();

    h.scroller.scrollTop -= 500;
    h.fireScroll();
    const parked = h.scroller.scrollTop;

    h.grow(600);
    h.fireResize();
    h.fireScroll();
    expect(h.scroller.scrollTop).toBe(parked);
    expect(h.atBottom()).toBe(false);
    h.destroy();
  });

  test('a shrink clamp keeps the pin: only moving away from the bottom unsticks', () => {
    const h = createScroller({contentHeight: 5000});
    h.scroller.scrollTop = 99_999;
    h.fireScroll();
    expect(h.atBottom()).toBe(true);

    // Spacers re-price downward as measured heights land: the browser clamps
    // scrollTop to the new bottom and fires a scroll event whose scrollTop
    // DECREASED. No user moved - the pin must hold through it.
    h.shrink(800);
    h.fireScroll();
    expect(h.atBottom()).toBe(true);

    // ...and the next growth burst must still be taken back.
    h.grow(600);
    h.fireResize();
    expect(h.atBottom()).toBe(true);

    // A real user movement (up, away from the bottom) still unsticks.
    h.scroller.scrollTop -= 900;
    h.fireScroll();
    h.grow(300);
    h.fireResize();
    expect(h.atBottom()).toBe(false);
    h.destroy();
  });

  test('a raced bottom jump does not latch - only a clean bottom event does', () => {
    const h = createScroller({contentHeight: 5000});
    // A jump whose scroll event is raced by growth must NOT latch: a
    // growth-tolerant latch rides the bottom during the mount's progressive
    // row promotion, visibly crawling the viewport down the list. The core's
    // armed end anchor owns re-pinning until a clean bottomed event latches.
    h.scroller.scrollTop = 99_999;
    h.grow(800);
    h.fireScroll();
    expect(h.atBottom()).toBe(false);

    h.scroller.scrollTop = 99_999;
    h.fireScroll();
    expect(h.atBottom()).toBe(true);

    h.grow(400);
    h.fireResize();
    expect(h.atBottom()).toBe(true);
    h.destroy();
  });
});
