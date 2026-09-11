import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChapterCoordinator } from "./chapter-coordinator";
import { RESET_ABSENCE_MS } from "./visibility";

class TestIntersectionObserver {
  static current: TestIntersectionObserver | undefined;

  readonly callback: IntersectionObserverCallback;
  readonly options: IntersectionObserverInit | undefined;
  readonly observe = vi.fn<(element: Element) => void>();
  readonly unobserve = vi.fn<(element: Element) => void>();
  readonly disconnect = vi.fn<() => void>();

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.options = options;
    TestIntersectionObserver.current = this;
  }

  emit(entries: IntersectionObserverEntry[]) {
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

class TestResizeObserver {
  static current: TestResizeObserver | undefined;

  readonly callback: ResizeObserverCallback;
  readonly observe = vi.fn<(element: Element) => void>();
  readonly unobserve = vi.fn<(element: Element) => void>();
  readonly disconnect = vi.fn<() => void>();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    TestResizeObserver.current = this;
  }

  emit(entries: ResizeObserverEntry[] = []) {
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

const clock = {
  now: 0,
  visibilityState: "visible" as DocumentVisibilityState,
};

const chapterElement = (): HTMLElement => {
  const element = document.createElement("div");
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    top: 0,
    bottom: 800,
    height: 800,
  } as DOMRect);
  return element;
};

const setChapterBounds = (element: HTMLElement, top: number, bottom: number, height = 800) => {
  vi.mocked(element.getBoundingClientRect).mockReturnValue({ top, bottom, height } as DOMRect);
};

const intersectionEntry = (target: HTMLElement, intersectionHeight: number, targetHeight = 800) =>
  ({
    target,
    intersectionRect: { height: intersectionHeight },
    boundingClientRect: { height: targetHeight },
  }) as unknown as IntersectionObserverEntry;

const advance = async (milliseconds: number) => {
  clock.now += milliseconds;
  await vi.advanceTimersByTimeAsync(milliseconds);
};

const setVisibility = (visibilityState: DocumentVisibilityState) => {
  clock.visibilityState = visibilityState;
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  clock.now = 0;
  clock.visibilityState = "visible";
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.spyOn(performance, "now").mockImplementation(() => clock.now);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => clock.visibilityState);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => clock.visibilityState === "hidden");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  TestIntersectionObserver.current = undefined;
  TestResizeObserver.current = undefined;
});

describe("chapter coordinator", () => {
  it("starts at exactly 50 percent after the dwell and pauses below it immediately", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });

    observer.emit([intersectionEntry(element, 400)]);
    await advance(199);
    expect(active).toEqual([]);

    await advance(1);
    expect(active).toEqual([true]);

    observer.emit([intersectionEntry(element, 399)]);
    expect(active).toEqual([true, false]);

    coordinator.destroy();
  });

  it("waits for dwell and selects the most visible ready frame", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const compose = chapterElement();
    const decide = chapterElement();
    const composeActive: boolean[] = [];
    const decideActive: boolean[] = [];

    coordinator.register({
      id: "discuss",
      element: compose,
      onActive: (active) => composeActive.push(active),
    });
    coordinator.register({
      id: "decide",
      element: decide,
      onActive: (active) => decideActive.push(active),
    });

    observer.emit([intersectionEntry(compose, 720), intersectionEntry(decide, 640)]);
    await advance(199);
    expect(composeActive).toEqual([]);
    expect(decideActive).toEqual([]);

    await advance(1);
    expect(composeActive).toEqual([true]);
    expect(decideActive).toEqual([]);

    observer.emit([intersectionEntry(compose, 600), intersectionEntry(decide, 800)]);
    expect(composeActive).toEqual([true, false]);
    expect(decideActive).toEqual([true]);

    coordinator.destroy();
  });

  it("preserves a shorter or interrupted zero-visibility absence", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(RESET_ABSENCE_MS - 1);
    expect(reset).not.toHaveBeenCalled();

    observer.emit([intersectionEntry(element, 400)]);
    await advance(200);
    expect(active).toEqual([true, false, true]);

    observer.emit([intersectionEntry(element, 0)]);
    await advance(RESET_ABSENCE_MS - 1);
    observer.emit([intersectionEntry(element, 400)]);
    await advance(200);
    expect(reset).not.toHaveBeenCalled();

    coordinator.destroy();
  });

  it("marks an eight-second absence for reset and resets before return eligibility", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(RESET_ABSENCE_MS);
    expect(reset).not.toHaveBeenCalled();

    observer.emit([intersectionEntry(element, 640)]);
    expect(reset).toHaveBeenCalledOnce();
    expect(active).toEqual([true, false]);

    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("starts the full dwell when a reset return crosses the visibility threshold", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(RESET_ABSENCE_MS);

    observer.emit([intersectionEntry(element, 80)]);
    expect(reset).toHaveBeenCalledOnce();
    await advance(100);
    observer.emit([intersectionEntry(element, 400)]);
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("resets a completed chapter only after it has been absent for eight seconds", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: true });
    expect(active).toEqual([true, false]);

    await advance(RESET_ABSENCE_MS);
    expect(reset).not.toHaveBeenCalled();

    observer.emit([intersectionEntry(element, 0)]);
    await advance(RESET_ABSENCE_MS);
    expect(reset).not.toHaveBeenCalled();

    observer.emit([intersectionEntry(element, 640)]);
    expect(reset).toHaveBeenCalledOnce();
    await advance(200);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("cancels a fast flyby and requires a fresh dwell", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(100);
    observer.emit([intersectionEntry(element, 160)]);
    await advance(300);
    expect(active).toEqual([]);

    observer.emit([intersectionEntry(element, 640)]);
    await advance(199);
    expect(active).toEqual([]);
    await advance(1);
    expect(active).toEqual([true]);

    coordinator.destroy();
  });

  it("restarts dwell across manual pause, completion, and replay flags", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });
    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    expect(active).toEqual([true]);

    coordinator.update("discuss", { manualPaused: true, completed: false });
    expect(active).toEqual([true, false]);

    coordinator.update("discuss", { manualPaused: false, completed: false });
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.update("discuss", { manualPaused: false, completed: true });
    expect(active).toEqual([true, false, true, false]);

    coordinator.update("discuss", { manualPaused: false, completed: false });
    await advance(200);
    expect(active).toEqual([true, false, true, false, true]);

    coordinator.destroy();
  });

  it("pauses the active chapter while hidden and starts a new dwell on resume", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });
    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    expect(active).toEqual([true]);

    setVisibility("hidden");
    expect(active).toEqual([true, false]);
    await advance(500);
    expect(active).toEqual([true, false]);

    setVisibility("visible");
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("does not count document suspension toward the absence reset", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const reset = vi.fn();
    coordinator.register({ id: "discuss", element, onActive: vi.fn(), onReset: reset });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(2000);
    setVisibility("hidden");
    await advance(RESET_ABSENCE_MS * 2);
    setVisibility("visible");

    expect(reset).not.toHaveBeenCalled();
    await advance(200);
    expect(reset).not.toHaveBeenCalled();

    coordinator.destroy();
  });

  it("preserves actual zero absence while the document is hidden", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const reset = vi.fn();
    coordinator.register({ id: "discuss", element, onActive: vi.fn(), onReset: reset });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(2000);
    setChapterBounds(element, 900, 900);
    setVisibility("hidden");
    await advance(RESET_ABSENCE_MS - 1000);
    setVisibility("visible");
    expect(reset).not.toHaveBeenCalled();

    setChapterBounds(element, 0, 800);
    TestResizeObserver.current?.emit();
    expect(reset).toHaveBeenCalledOnce();

    coordinator.destroy();
  });

  it("does not count panel suspension toward the absence reset", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: false, suspended: true });
    expect(active).toEqual([true, false]);

    await advance(RESET_ABSENCE_MS * 2);
    coordinator.update("discuss", { manualPaused: false, completed: false, suspended: false });
    expect(reset).not.toHaveBeenCalled();
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("applies an accrued zero reset on return while panel suspension is active", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    setChapterBounds(element, 900, 900);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(2000);

    coordinator.setSuspended(true);
    await advance(RESET_ABSENCE_MS - 1000);
    setChapterBounds(element, 0, 800);
    TestResizeObserver.current?.emit();

    expect(reset).toHaveBeenCalledOnce();
    expect(active).toEqual([true, false]);

    coordinator.setSuspended(false);
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("suspends all chapters through the coordinator while a panel is open", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    expect(active).toEqual([true]);

    coordinator.setSuspended(true);
    expect(active).toEqual([true, false]);
    await advance(RESET_ABSENCE_MS * 2);

    coordinator.setSuspended(false);
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("interrupts zero absence when geometry becomes visible during panel suspension", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const reset = vi.fn();
    coordinator.register({ id: "discuss", element, onActive: vi.fn(), onReset: reset });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    setChapterBounds(element, 900, 900);
    observer.emit([intersectionEntry(element, 0)]);
    await advance(2000);

    coordinator.setSuspended(true);
    setChapterBounds(element, 0, 800);
    TestResizeObserver.current?.emit();
    await advance(RESET_ABSENCE_MS * 2);
    coordinator.setSuspended(false);

    expect(reset).not.toHaveBeenCalled();

    coordinator.destroy();
  });

  it("starts and completes zero absence while panel suspension is active", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    const reset = vi.fn();
    coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
      onReset: reset,
    });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    coordinator.setSuspended(true);
    setChapterBounds(element, 900, 900);
    TestResizeObserver.current?.emit();
    await advance(RESET_ABSENCE_MS);

    setChapterBounds(element, 0, 800);
    TestResizeObserver.current?.emit();
    expect(reset).toHaveBeenCalledOnce();
    expect(active).toEqual([true, false]);

    coordinator.setSuspended(false);
    await advance(199);
    expect(active).toEqual([true, false]);
    await advance(1);
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("activates a completed chapter on an explicit replay without the dwell", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });

    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: true });
    expect(active).toEqual([true, false]);

    coordinator.replay("discuss");
    expect(active).toEqual([true, false, true]);

    coordinator.update("discuss", { manualPaused: false, completed: false });
    expect(active).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("lets an explicit replay outrank a more visible neighbour", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const compose = chapterElement();
    const decide = chapterElement();
    const composeActive: boolean[] = [];
    const decideActive: boolean[] = [];
    coordinator.register({
      id: "discuss",
      element: compose,
      onActive: (value) => composeActive.push(value),
    });
    coordinator.register({
      id: "decide",
      element: decide,
      onActive: (value) => decideActive.push(value),
    });

    observer.emit([intersectionEntry(compose, 640), intersectionEntry(decide, 800)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: true });
    expect(decideActive).toEqual([true]);
    expect(composeActive).toEqual([]);

    coordinator.replay("discuss");
    expect(composeActive).toEqual([true]);
    expect(decideActive).toEqual([true, false]);

    coordinator.destroy();
  });

  it("clears an unfulfilled replay request when the chapter leaves the viewport", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const compose = chapterElement();
    const decide = chapterElement();
    const composeActive: boolean[] = [];
    const decideActive: boolean[] = [];
    coordinator.register({
      id: "discuss",
      element: compose,
      onActive: (value) => composeActive.push(value),
    });
    coordinator.register({
      id: "decide",
      element: decide,
      onActive: (value) => decideActive.push(value),
    });

    observer.emit([intersectionEntry(compose, 640), intersectionEntry(decide, 800)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: true });
    coordinator.replay("discuss");
    expect(composeActive).toEqual([true]);

    observer.emit([intersectionEntry(compose, 0), intersectionEntry(decide, 800)]);
    expect(composeActive).toEqual([true, false]);
    expect(decideActive).toEqual([true, false, true]);

    observer.emit([intersectionEntry(compose, 640), intersectionEntry(decide, 800)]);
    await advance(200);
    expect(composeActive).toEqual([true, false]);
    expect(decideActive).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("returns selection to visibility once a replayed chapter finishes again", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    if (!observer) throw new Error("Expected intersection observer");

    const compose = chapterElement();
    const decide = chapterElement();
    const composeActive: boolean[] = [];
    const decideActive: boolean[] = [];
    coordinator.register({
      id: "discuss",
      element: compose,
      onActive: (value) => composeActive.push(value),
    });
    coordinator.register({
      id: "decide",
      element: decide,
      onActive: (value) => decideActive.push(value),
    });

    observer.emit([intersectionEntry(compose, 640), intersectionEntry(decide, 800)]);
    await advance(200);
    coordinator.update("discuss", { manualPaused: false, completed: true });
    coordinator.replay("discuss");
    coordinator.update("discuss", { manualPaused: false, completed: false });
    expect(composeActive).toEqual([true]);

    coordinator.update("discuss", { manualPaused: false, completed: true });
    expect(composeActive).toEqual([true, false]);
    expect(decideActive).toEqual([true, false, true]);

    coordinator.destroy();
  });

  it("unregisters a chapter and ignores later observer updates", async () => {
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    const resizeObserver = TestResizeObserver.current;
    if (!(observer && resizeObserver)) throw new Error("Expected browser observers");

    const element = chapterElement();
    const active: boolean[] = [];
    const unregister = coordinator.register({
      id: "discuss",
      element,
      onActive: (value) => active.push(value),
    });
    expect(observer.observe).toHaveBeenCalledWith(element);
    expect(resizeObserver.observe).toHaveBeenCalledWith(element);
    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    expect(active).toEqual([true]);

    unregister();
    expect(observer.unobserve).toHaveBeenCalledWith(element);
    expect(resizeObserver.unobserve).toHaveBeenCalledWith(element);
    expect(active).toEqual([true, false]);

    observer.emit([intersectionEntry(element, 640)]);
    await advance(300);
    expect(active).toEqual([true, false]);
    coordinator.update("discuss", { manualPaused: false, completed: false });
    expect(active).toEqual([true, false]);

    coordinator.destroy();
  });

  it("only owns layout listeners and cleans all observers and listeners on destroy", async () => {
    const windowAdd = vi.spyOn(window, "addEventListener");
    const documentAdd = vi.spyOn(document, "addEventListener");
    const windowRemove = vi.spyOn(window, "removeEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");
    const coordinator = createChapterCoordinator();
    const observer = TestIntersectionObserver.current;
    const resizeObserver = TestResizeObserver.current;
    if (!(observer && resizeObserver)) throw new Error("Expected browser observers");

    const inputEvents = new Set([
      "wheel",
      "scroll",
      "touchstart",
      "touchmove",
      "touchend",
      "pointerdown",
      "pointermove",
      "pointerup",
      "keydown",
    ]);
    const windowEvents = windowAdd.mock.calls.map(([type]) => type);
    const documentEvents = documentAdd.mock.calls.map(([type]) => type);
    expect(windowEvents).toEqual(["resize"]);
    expect(documentEvents).toEqual(["visibilitychange"]);
    expect(windowEvents.some((type) => inputEvents.has(type))).toBe(false);
    expect(documentEvents.some((type) => inputEvents.has(type))).toBe(false);

    const element = chapterElement();
    const active: boolean[] = [];
    coordinator.register({ id: "discuss", element, onActive: (value) => active.push(value) });
    observer.emit([intersectionEntry(element, 640)]);
    await advance(200);
    coordinator.destroy();

    expect(active).toEqual([true, false]);
    expect(observer.disconnect).toHaveBeenCalledOnce();
    expect(resizeObserver.disconnect).toHaveBeenCalledOnce();
    expect(windowRemove).toHaveBeenCalledWith("resize", windowAdd.mock.calls[0]?.[1]);
    expect(documentRemove).toHaveBeenCalledWith("visibilitychange", documentAdd.mock.calls[0]?.[1]);
  });
});
