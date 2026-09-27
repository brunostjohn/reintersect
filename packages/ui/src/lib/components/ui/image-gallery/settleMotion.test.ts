import PhotoSwipe from "photoswipe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bindSettleMotion } from "./settleMotion.ts";

const SETTLE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

const handles: { cancel: ReturnType<typeof vi.fn> }[] = [];

const animate = vi.fn(() => {
  const handle = { cancel: vi.fn(), finished: Promise.resolve() };
  handles.push(handle);
  return handle;
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clearTimeout(frame));
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  animate.mockClear();
  handles.length = 0;
  vi.unstubAllGlobals();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const rect = ({ left, top, width, height }: Pick<DOMRect, "left" | "top" | "width" | "height">) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

const createViewer = () => {
  const opener = document.createElement("button");
  document.body.append(opener);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    rect({ left: 10, top: 20, width: 1000, height: 800 }),
  );
  Object.defineProperty(opener, "getBoundingClientRect", {
    value: () => rect({ left: 100, top: 200, width: 224, height: 64 }),
  });
  const pswp = new PhotoSwipe({
    dataSource: [{ html: "<p>Page</p>" }],
    showHideAnimationType: "fade",
    showAnimationDuration: 240,
    hideAnimationDuration: 180,
  });
  const opened = vi.fn();
  pswp.on("openingAnimationEnd", opened);
  bindSettleMotion({ pswp, opener });
  pswp.init();

  return { pswp, opened };
};

it("settles in from the opener's centre and releases the transform when opened", async () => {
  const { pswp, opened } = createViewer();

  expect(pswp.scrollWrap?.style.transform).toBe("scale(0.96)");
  expect(pswp.scrollWrap?.style.transformOrigin).toBe("202px 212px");
  expect(animate).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(0);
  expect(animate).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(16);
  expect(animate).toHaveBeenCalledExactlyOnceWith([{ transform: "scale(1)" }], {
    duration: 240,
    easing: SETTLE_EASING,
    fill: "forwards",
  });

  await vi.runAllTimersAsync();

  expect(opened).toHaveBeenCalledOnce();
  expect(handles[0]?.cancel).toHaveBeenCalled();
  expect(pswp.scrollWrap?.style.transform).toBe("");
  expect(pswp.scrollWrap?.style.transformOrigin).toBe("202px 212px");
});

it("settles away over the shorter close duration", async () => {
  const { pswp } = createViewer();
  await vi.runAllTimersAsync();
  animate.mockClear();

  pswp.close();
  await vi.advanceTimersByTimeAsync(16);

  expect(animate).toHaveBeenCalledExactlyOnceWith([{ transform: "scale(0.97)" }], {
    duration: 180,
    easing: SETTLE_EASING,
    fill: "forwards",
  });
});

it("animates nothing when the viewer prefers reduced motion", async () => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({
      matches: media.includes("prefers-reduced-motion"),
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  const { pswp, opened } = createViewer();
  await vi.runAllTimersAsync();
  pswp.close();
  await vi.runAllTimersAsync();

  expect(opened).toHaveBeenCalledOnce();
  expect(animate).not.toHaveBeenCalled();
  expect(pswp.scrollWrap?.style.transform).toBe("");
  expect(pswp.scrollWrap?.style.transformOrigin).toBe("");
});

it("cancels the settle and clears its inline styles on destroy", async () => {
  const { pswp } = createViewer();
  const { scrollWrap } = pswp;
  expect(scrollWrap?.style.transform).toBe("scale(0.96)");
  await vi.advanceTimersByTimeAsync(16);

  pswp.destroy();

  expect(handles[0]?.cancel).toHaveBeenCalled();
  expect(scrollWrap?.style.transform).toBe("");
  expect(scrollWrap?.style.transformOrigin).toBe("");
});

it.each([
  ["before the timeout", 0],
  ["before the frame", 1],
])("never starts the settle when destroyed %s", async (_phase, elapsed) => {
  const { pswp } = createViewer();
  const { scrollWrap } = pswp;
  if (elapsed > 0) await vi.advanceTimersByTimeAsync(elapsed);

  pswp.destroy();
  await vi.runAllTimersAsync();

  expect(animate).not.toHaveBeenCalled();
  expect(scrollWrap?.style.transform).toBe("");
  expect(scrollWrap?.style.transformOrigin).toBe("");
});
