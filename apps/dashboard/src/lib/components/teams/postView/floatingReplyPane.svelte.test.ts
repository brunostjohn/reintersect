import { measureViewportFrame } from "@reintersect/ui/viewportFrame";
import { flushSync } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import { floatingReplyPane } from "./floatingReplyPane.svelte";

interface ViewportStub extends EventTarget {
  offsetTop: number;
  height: number;
  scale: number;
}

const stubViewport = (height: number) => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal("innerHeight", height);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(height);
  const viewport: ViewportStub = Object.assign(new EventTarget(), {
    offsetTop: 0,
    height,
    scale: 1,
  });
  vi.stubGlobal("visualViewport", viewport);
  vi.spyOn(document.body, "getBoundingClientRect").mockImplementation(() => {
    const frame = measureViewportFrame();
    return new DOMRect(0, frame.offsetTop, 400, frame.height);
  });
  const editor = document.createElement("textarea");
  document.body.append(editor);
  editor.focus();
  return viewport;
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("positions floating controls within the scrollport, excluding borders and the scrollbar", () => {
  const viewport = stubViewport(1000);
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
});

it("re-bases bounds into frame coordinates while the keyboard pans the viewport", () => {
  const viewport = stubViewport(900);
  const element = document.createElement("div");
  const layout = { top: 0, height: 900 };
  element.getBoundingClientRect = () => new DOMRect(0, layout.top, 400, layout.height);
  Object.defineProperties(element, {
    clientLeft: { value: 0 },
    clientWidth: { value: 400 },
  });
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();
    expect(pane.bounds).toMatchObject({ top: 0, bottom: 900 });

    layout.height = 500;
    viewport.height = 500;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();
    expect(pane.bounds).toMatchObject({ top: 0, bottom: 500 });

    layout.top = 80;
    viewport.offsetTop = 80;
    viewport.dispatchEvent(new Event("scroll"));
    flushSync();
    expect(pane.bounds).toMatchObject({ top: 0, bottom: 500 });

    layout.top = 0;
    layout.height = 900;
    viewport.offsetTop = 0;
    viewport.height = 900;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();
    expect(pane.bounds).toMatchObject({ top: 0, bottom: 900 });
  });
  cleanup();
});

it("clips bounds to the frame when the scrollport extends past it", () => {
  const viewport = stubViewport(900);
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(0, 0, 400, 900);
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();

    viewport.height = 500;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();
    expect(pane.bounds?.bottom).toBe(500);
  });
  cleanup();
});

it("uses the body coordinate origin when native focus scrolls the document", () => {
  const viewport = stubViewport(714);
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(0, 0, 400, viewport.height);
  vi.spyOn(document.body, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 400, viewport.height),
  );
  const cleanup = $effect.root(() => {
    const pane = floatingReplyPane(() => element);
    flushSync();

    viewport.height = 377;
    viewport.offsetTop = 337;
    viewport.dispatchEvent(new Event("resize"));
    flushSync();

    expect(pane.bounds).toMatchObject({ top: 0, bottom: 377 });
  });
  cleanup();
});
