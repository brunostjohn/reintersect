import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyViewportFrame, ViewportFrame } from "./viewport-frame.svelte";

interface ViewportStub extends EventTarget {
  height: number;
  offsetTop: number;
  scale: number;
}

interface LayoutOptions {
  innerHeight?: number;
  clientHeight?: number;
}

const stubLayout = ({ innerHeight = 844, clientHeight = innerHeight }: LayoutOptions = {}) => {
  vi.stubGlobal("innerHeight", innerHeight);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(clientHeight);
};

const stubViewport = () => {
  const viewport: ViewportStub = Object.assign(new EventTarget(), {
    height: 844,
    offsetTop: 0,
    scale: 1,
  });
  vi.stubGlobal("visualViewport", viewport);
  return viewport;
};

const mountEditor = () => {
  const editor = document.createElement("textarea");
  document.body.append(editor);
  return editor;
};

const mountFrame = () => {
  const frame = new ViewportFrame();
  const measurements: ViewportFrame["measurement"][] = [];
  const dispose = $effect.root(() => {
    $effect(() => {
      measurements.push(frame.measurement);
    });
  });
  flushSync();
  return { frame, dispose, latest: () => measurements.at(-1) };
};

const resizeViewport = (viewport: ViewportStub, height: number, offsetTop = 0) => {
  viewport.height = height;
  viewport.offsetTop = offsetTop;
  viewport.dispatchEvent(new Event("resize"));
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
  stubLayout();
});

afterEach(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ViewportFrame", () => {
  it("shrinks to the visual viewport once a keyboard resize is observed with a focused editor", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();

    editor.focus();
    resizeViewport(viewport, 544, 80);

    expect(latest()).toEqual({
      layoutHeight: 844,
      height: 544,
      offsetTop: 80,
      keyboardHeight: 300,
    });
    dispose();
  });

  it("follows the pan while the keyboard stays open", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 544);

    viewport.offsetTop = 150;
    viewport.dispatchEvent(new Event("scroll"));
    flushSync();

    expect(latest()).toMatchObject({ height: 544, offsetTop: 150 });
    dispose();
  });

  it("ignores a shrunken viewport that was never observed as a resize while focused", () => {
    const viewport = stubViewport();
    viewport.height = 544;
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();

    editor.focus();
    vi.advanceTimersByTime(400);
    flushSync();

    expect(latest()).toMatchObject({ height: 844, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });

  it("tracks native focus scrolling before WebKit delivers its scroll events", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 507);

    vi.stubGlobal("scrollY", 337);
    vi.advanceTimersByTime(16);
    flushSync();

    expect(latest()).toMatchObject({ height: 507, offsetTop: 337 });

    viewport.offsetTop = 337;
    viewport.dispatchEvent(new Event("scroll"));
    vi.stubGlobal("scrollY", 200);
    window.dispatchEvent(new Event("scroll"));
    flushSync();

    expect(latest()).toMatchObject({ height: 507, offsetTop: 200 });
    dispose();
  });

  it("returns to the layout viewport after focus leaves the editor, even if the viewport stays stale", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 544, 120);
    expect(latest()).toMatchObject({ height: 544 });

    editor.blur();
    flushSync();
    expect(latest()).toMatchObject({ height: 544 });

    vi.advanceTimersByTime(400);
    flushSync();
    expect(latest()).toEqual({ layoutHeight: 844, height: 844, offsetTop: 0, keyboardHeight: 0 });

    editor.focus();
    vi.advanceTimersByTime(400);
    flushSync();
    expect(latest()).toMatchObject({ height: 844, keyboardHeight: 0 });
    dispose();
  });

  it("holds the frame across a tap that blurs the editor until the click lands", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 544, 120);

    document.dispatchEvent(new Event("touchstart"));
    editor.blur();
    resizeViewport(viewport, 844);
    expect(latest()).toMatchObject({ height: 544, offsetTop: 120 });

    document.dispatchEvent(new Event("click"));
    flushSync();
    expect(latest()).toMatchObject({ height: 844, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });

  it("does not hold the frame when a tap moves focus off a button into the editor", () => {
    const viewport = stubViewport();
    const button = document.createElement("button");
    document.body.append(button);
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    button.focus();

    document.dispatchEvent(new Event("touchstart"));
    editor.focus();
    resizeViewport(viewport, 544, 120);
    expect(latest()).toMatchObject({ height: 544, offsetTop: 120, keyboardHeight: 300 });
    dispose();
  });

  it("follows the keyboard immediately when focus leaves without a tap", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 544, 120);

    editor.blur();
    resizeViewport(viewport, 844);
    expect(latest()).toMatchObject({ height: 844, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });

  it("keeps the keyboard while focus moves between editable elements", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const search = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 544);

    search.focus();
    vi.advanceTimersByTime(400);
    flushSync();

    expect(latest()).toMatchObject({ height: 544, keyboardHeight: 300 });
    dispose();
  });

  it("keeps the keyboard height when innerHeight shrinks without resizing the CSS layout", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    stubLayout({ innerHeight: 544, clientHeight: 844 });
    resizeViewport(viewport, 544, 50);

    expect(latest()).toMatchObject({ height: 544, offsetTop: 50, keyboardHeight: 300 });
    dispose();
  });

  it("does not treat pinch zoom as a keyboard", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    viewport.scale = 2;
    stubLayout({ innerHeight: 422, clientHeight: 844 });
    resizeViewport(viewport, 422, 100);

    expect(latest()).toEqual({ layoutHeight: 844, height: 844, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });

  it("is a no-op when both viewports resize together", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    stubLayout({ innerHeight: 544 });
    resizeViewport(viewport, 544);

    expect(latest()).toEqual({ layoutHeight: 544, height: 544, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });

  it("ignores sub-pixel differences between the viewports", () => {
    const viewport = stubViewport();
    const editor = mountEditor();
    const { dispose, latest } = mountFrame();
    editor.focus();
    resizeViewport(viewport, 843.5);

    expect(latest()?.keyboardHeight).toBe(0);
    dispose();
  });

  it("falls back to the layout viewport without the Visual Viewport API", () => {
    vi.stubGlobal("visualViewport", null);
    const { dispose, latest } = mountFrame();

    expect(latest()).toMatchObject({ height: 844, offsetTop: 0, keyboardHeight: 0 });
    dispose();
  });
});

describe("applyViewportFrame", () => {
  it("publishes the frame geometry as custom properties on the element", () => {
    const element = document.createElement("div");

    applyViewportFrame(element, {
      layoutHeight: 844,
      height: 544,
      offsetTop: 80,
      keyboardHeight: 300,
    });
    expect(element.style.getPropertyValue("--viewport-height")).toBe("544px");
    expect(element.style.getPropertyValue("--viewport-offset-top")).toBe("80px");
    expect(element.style.getPropertyValue("--viewport-safe-bottom")).toBe("0px");
    expect(element.dataset.keyboard).toBe("open");

    applyViewportFrame(element, {
      layoutHeight: 844,
      height: 844,
      offsetTop: 0,
      keyboardHeight: 0,
    });
    expect(element.style.getPropertyValue("--viewport-height")).toBe("844px");
    expect(element.style.getPropertyValue("--viewport-offset-top")).toBe("0px");
    expect(element.style.getPropertyValue("--viewport-safe-bottom")).toBe(
      "env(safe-area-inset-bottom, 0px)",
    );
    expect(element.dataset.keyboard).toBe("closed");
  });
});
