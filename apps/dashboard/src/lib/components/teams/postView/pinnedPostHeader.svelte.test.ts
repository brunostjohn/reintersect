import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pinnedPostHeader } from "./pinnedPostHeader.svelte";

const observers: { measure: () => void; disconnect: ReturnType<typeof vi.fn> }[] = [];
const cleanups: (() => void)[] = [];

const mount = () => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      disconnect = vi.fn();
      observe = vi.fn();

      constructor(measure: () => void) {
        observers.push({ measure, disconnect: this.disconnect });
      }
    },
  );

  const scrollElement = document.createElement("div");
  scrollElement.style.paddingTop = "16px";
  const title = document.createElement("div");
  const header = document.createElement("div");
  const layout = { titleBottom: 200, headerHeight: 46 };
  scrollElement.getBoundingClientRect = () => new DOMRect(0, 100, 900, 700);
  title.getBoundingClientRect = () => new DOMRect(0, layout.titleBottom - 40, 400, 40);
  Object.defineProperty(header, "offsetHeight", { get: () => layout.headerHeight });
  const options = $state({ scrollElement, title, header, enabled: true });
  const holder: { current?: ReturnType<typeof pinnedPostHeader> } = {};
  const cleanup = $effect.root(() => {
    holder.current = pinnedPostHeader(() => options);
  });
  cleanups.push(cleanup);
  flushSync();
  if (!holder.current) throw new Error("Missing pinned header");

  return { state: holder.current, layout, options, scrollElement, cleanup };
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  observers.splice(0);
  vi.unstubAllGlobals();
});

describe("pinned post header", () => {
  it("appears only after the title leaves the reading area and releases its inset at the top", () => {
    const { state, layout, scrollElement } = mount();
    expect(state.visible).toBe(false);
    expect(state.viewportInset).toBe(0);

    layout.titleBottom = 123;
    scrollElement.dispatchEvent(new Event("scroll"));
    flushSync();
    expect(state.visible).toBe(true);
    expect(state.viewportInset).toBe(82);

    layout.titleBottom = 200;
    scrollElement.dispatchEvent(new Event("scroll"));
    flushSync();
    expect(state.visible).toBe(false);
    expect(state.viewportInset).toBe(0);
  });

  it("uses measured header height and disables the overlay for editing or narrow panes", () => {
    const { state, layout, options, scrollElement } = mount();
    layout.titleBottom = 0;
    scrollElement.dispatchEvent(new Event("scroll"));
    layout.headerHeight = 60;
    observers[0]?.measure();
    flushSync();
    expect(state.viewportInset).toBe(96);

    options.enabled = false;
    flushSync();
    expect(state.visible).toBe(false);
    expect(state.viewportInset).toBe(0);
    expect(observers[0]?.disconnect).toHaveBeenCalledOnce();

    scrollElement.dispatchEvent(new Event("scroll"));
    expect(state.visible).toBe(false);
    options.enabled = true;
    flushSync();
    expect(state.visible).toBe(true);
  });

  it("stops observing and responding to scroll when the post unmounts", () => {
    const { state, layout, scrollElement, cleanup } = mount();
    cleanup();
    layout.titleBottom = 0;
    scrollElement.dispatchEvent(new Event("scroll"));
    flushSync();
    expect(state.visible).toBe(false);
    expect(observers[0]?.disconnect).toHaveBeenCalledOnce();
  });
});
