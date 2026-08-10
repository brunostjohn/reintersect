import { cleanup as cleanupComponents, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ScrollHoverShellTest from "./ScrollHoverShell.test.svelte";
import { ScrollCalm } from "./scrollCalm.svelte";
import { ScrollHoverState } from "./scrollHover.svelte";

const elementFromPointDescriptor = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
const scrollingElementDescriptor = Object.getOwnPropertyDescriptor(document, "scrollingElement");

const setElementFromPoint = (target: Element) => {
  const elementFromPoint = vi.fn(() => target);
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: elementFromPoint,
  });
  return elementFromPoint;
};

const mountScrollHover = () => {
  const scroller = document.createElement("div");
  const target = document.createElement("div");
  scroller.append(target);
  document.body.append(scroller);

  const holder: { scrollCalm?: ScrollCalm; scrollHover?: ScrollHoverState } = {};
  const cleanup = $effect.root(() => {
    const scrollHover = new ScrollHoverState(() => scroller);
    holder.scrollHover = scrollHover;
    holder.scrollCalm = new ScrollCalm({
      getElement: () => scroller,
      onScrollCancel: scrollHover.cancel,
      onScrollEnd: scrollHover.reconcile,
      onScrollStart: scrollHover.invalidate,
    });
  });
  flushSync();

  const { scrollHover } = holder;
  if (!scrollHover) throw new Error("Expected scroll hover reconciler");

  return { cleanup, scroller, scrollHover, target };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  cleanupComponents();
  document.body.replaceChildren();
  if (elementFromPointDescriptor) {
    Object.defineProperty(document, "elementFromPoint", elementFromPointDescriptor);
  } else {
    Reflect.deleteProperty(document, "elementFromPoint");
  }
  if (scrollingElementDescriptor) {
    Object.defineProperty(document, "scrollingElement", scrollingElementDescriptor);
  } else {
    Reflect.deleteProperty(document, "scrollingElement");
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ScrollHover", () => {
  test("reconciles the hovered target once after a scroll burst", () => {
    const { cleanup, scroller, scrollHover, target } = mountScrollHover();
    const elementFromPoint = setElementFromPoint(target);

    target.dispatchEvent(
      new MouseEvent("pointermove", { bubbles: true, clientX: 40, clientY: 80 }),
    );
    expect(scrollHover.containsPointer(target)).toBe(true);

    scroller.dispatchEvent(new Event("scroll"));
    scroller.dispatchEvent(new Event("scroll"));
    expect(scrollHover.containsPointer(target)).toBe(false);

    vi.advanceTimersByTime(119);
    expect(elementFromPoint).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    flushSync();
    expect(elementFromPoint).toHaveBeenCalledOnce();
    expect(elementFromPoint).toHaveBeenCalledWith(40, 80);
    expect(scrollHover.containsPointer(target)).toBe(true);

    cleanup();
  });

  test("keeps hover cleared when no pointer position has been observed", () => {
    const { cleanup, scroller, scrollHover, target } = mountScrollHover();
    const elementFromPoint = setElementFromPoint(target);

    scroller.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(120);
    flushSync();

    expect(elementFromPoint).not.toHaveBeenCalled();
    expect(scrollHover.containsPointer(target)).toBe(false);

    cleanup();
  });

  test("refreshes hover through the shell after a delayed row DOM commit", async () => {
    const view = render(ScrollHoverShellTest, { loaded: false });
    const placeholder = screen.getByTestId("hover-placeholder");
    const row = placeholder.closest("[data-vrow-index]");
    const scroller = view.container.firstElementChild;
    if (!(row instanceof HTMLElement)) throw new Error("Expected virtual row wrapper");
    if (!(scroller instanceof HTMLElement)) throw new Error("Expected scroll element");

    const elementFromPoint = setElementFromPoint(row);
    elementFromPoint.mockImplementation(() => screen.queryByTestId("hover-target") ?? row);

    await fireEvent.wheel(row, { clientX: 40, clientY: 80 });
    await fireEvent.scroll(scroller);
    vi.advanceTimersByTime(120);
    flushSync();

    expect(elementFromPoint).toHaveBeenCalledOnce();

    await view.rerender({ loaded: true });
    flushSync();

    expect(elementFromPoint).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("hover-target").textContent).toContain("hovering");
  });

  test("observes document scrolling for a window virtualizer", () => {
    Object.defineProperty(document, "scrollingElement", {
      configurable: true,
      value: document.documentElement,
    });
    const onScrollEnd = vi.fn();
    const cleanup = $effect.root(() => {
      new ScrollCalm({ getElement: () => document.documentElement, onScrollEnd });
    });
    flushSync();

    document.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(120);
    expect(onScrollEnd).toHaveBeenCalledOnce();
    cleanup();
  });

  test("cancels an active scroll when its element changes", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");
    const state = $state({ element: first });
    const onScrollCancel = vi.fn();
    const cleanup = $effect.root(() => {
      new ScrollCalm({ getElement: () => state.element, onScrollCancel });
    });
    flushSync();

    first.dispatchEvent(new Event("scroll"));
    state.element = second;
    flushSync();
    expect(onScrollCancel).toHaveBeenCalledOnce();
    cleanup();
  });
});
