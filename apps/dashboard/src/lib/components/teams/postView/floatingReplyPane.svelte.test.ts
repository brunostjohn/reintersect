import { flushSync } from "svelte";
import { expect, it, vi } from "vitest";
import { floatingReplyPane } from "./floatingReplyPane.svelte";

it("positions floating controls within the scrollport, excluding borders and the scrollbar", () => {
  vi.stubGlobal("innerHeight", 1000);
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 1000, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(280, 0, 1440, 900);
  Object.defineProperties(element, {
    clientLeft: { value: 1 },
    clientWidth: { value: 1422 },
  });
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();
    expect(pane.bounds).toMatchObject({ left: 281, width: 1422, bottom: 900 });

    viewport.scale = 2;
    viewport.height = 500;
    viewport.offsetTop = 500;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();
    expect(pane.bounds?.bottom).toBe(900);
  });
  cleanup();
  vi.unstubAllGlobals();
});

it.each([900, 500])(
  "keeps the keyboard anchor when native focus shifts the pane above it with innerHeight %i",
  (innerHeight) => {
    vi.stubGlobal(
      "ResizeObserver",
      class ResizeObserverStub {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 900, scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("innerHeight", 900);
    vi.stubGlobal("innerWidth", 400);
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(900);
    const element = document.createElement("div");
    const layout = { top: 0 };
    element.getBoundingClientRect = () => new DOMRect(0, layout.top, 400, 900);
    Object.defineProperties(element, {
      clientHeight: { value: 900 },
      clientWidth: { value: 400 },
    });
    const cleanup = $effect.root(() => {
      const pane = floatingReplyPane(() => element);
      flushSync();
      expect(pane.bounds?.bottom).toBe(900);

      const steps = [
        { height: 500, offsetTop: 0, paneTop: 0, bottom: 500 },
        { height: 500, offsetTop: 0, paneTop: -420, bottom: 500 },
        { height: 500, offsetTop: 0, paneTop: -460, bottom: 500 },
        { height: 500, offsetTop: 80, paneTop: -340, bottom: 580 },
        { height: 500, offsetTop: 0, paneTop: 0, bottom: 500 },
        { height: 900, offsetTop: 0, paneTop: 0, bottom: 900 },
        { height: 500, offsetTop: 0, paneTop: -430, bottom: 500 },
        { height: 500, offsetTop: 0, paneTop: 0, bottom: 500 },
      ];

      for (const step of steps) {
        layout.top = step.paneTop;
        viewport.height = step.height;
        viewport.offsetTop = step.offsetTop;
        vi.stubGlobal("innerHeight", step.height === 900 ? 900 : innerHeight);
        viewport.dispatchEvent(new Event("resize"));
        viewport.dispatchEvent(new Event("scroll"));
        flushSync();
        expect(pane.bounds?.bottom).toBe(step.bottom);
      }
    });
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  },
);

it("keeps floating controls above the keyboard and excludes the covered viewport", () => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 500, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(0, 0, 400, 900);
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();
    expect(pane.bounds?.bottom).toBe(500);
    expect(pane.viewportInsets.bottom).toBe(400);

    viewport.height = 900;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();
    expect(pane.bounds?.bottom).toBe(900);
    expect(pane.viewportInsets.bottom).toBe(0);
  });
  cleanup();
  vi.unstubAllGlobals();
});

it("follows viewport panning and repeated keyboard resizes when innerHeight also shrinks", () => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 900, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("innerHeight", 900);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(900);
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(0, 0, 400, 900);
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();
    expect(pane.bounds?.bottom).toBe(900);

    const steps = [
      { height: 500, offsetTop: 0, event: "resize", bottom: 500, inset: 400 },
      { height: 500, offsetTop: 80, event: "scroll", bottom: 580, inset: 320 },
      { height: 450, offsetTop: 80, event: "resize", bottom: 530, inset: 370 },
      { height: 900, offsetTop: 0, event: "resize", bottom: 900, inset: 0 },
      { height: 530, offsetTop: 0, event: "resize", bottom: 530, inset: 370 },
      { height: 530, offsetTop: 120, event: "scroll", bottom: 650, inset: 250 },
      { height: 480, offsetTop: 120, event: "resize", bottom: 600, inset: 300 },
      { height: 900, offsetTop: 0, event: "resize", bottom: 900, inset: 0 },
    ];

    for (const step of steps) {
      viewport.height = step.height;
      viewport.offsetTop = step.offsetTop;
      vi.stubGlobal("innerHeight", step.height);
      viewport.dispatchEvent(new Event(step.event));
      flushSync();
      expect(pane.bounds?.bottom).toBe(step.bottom);
      expect(pane.viewportInsets.bottom).toBe(step.inset);
    }
  });
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
