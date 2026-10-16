import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScrollArea from "./scroll-area.svelte";

const viewportOf = (container: HTMLElement) => {
  const viewport = container.querySelector<HTMLElement>("[data-scroll-area-viewport]");
  if (!viewport) throw new Error("ScrollArea viewport was not rendered");

  return viewport;
};

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ScrollArea", () => {
  it.each([undefined, "vertical", "horizontal", "both"] as const)(
    "contains scroll chaining on the actual viewport with orientation %s",
    (orientation) => {
      const { container } = render(ScrollArea, { orientation });
      const viewport = viewportOf(container);
      const root = container.querySelector("[data-scroll-area-root]");

      expect(viewport.classList.contains("overscroll-contain")).toBe(true);
      expect(viewport.classList.contains("overscroll-none")).toBe(false);
      expect(root?.classList.contains("overscroll-contain")).toBe(false);
    },
  );

  it("keeps viewport selector overrides on the root without an inline overscroll policy", () => {
    const className = "[&_[data-scroll-area-viewport]]:overscroll-none";
    const { container } = render(ScrollArea, { class: className });
    const viewport = viewportOf(container);
    const root = container.querySelector("[data-scroll-area-root]");

    expect(root?.classList.contains(className)).toBe(true);
    expect(viewport.matches("[data-scroll-area-root] [data-scroll-area-viewport]")).toBe(true);
    expect(viewport.style.getPropertyValue("overscroll-behavior")).toBe("");
  });

  it.each(["wheel", "touchmove"])("does not cancel native %s events", (type) => {
    const { container } = render(ScrollArea);
    const viewport = viewportOf(container);
    const event = new Event(type, { bubbles: true, cancelable: true });

    expect(viewport.classList.contains("touch-none")).toBe(false);
    expect(viewport.dispatchEvent(event)).toBe(true);
    expect(event.defaultPrevented).toBe(false);
  });
});
