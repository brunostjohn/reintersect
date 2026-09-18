import PhotoSwipe from "photoswipe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const createViewer = () => {
  const viewer = new PhotoSwipe({
    dataSource: [{ html: "<p>Image loading</p>" }],
    showHideAnimationType: "fade",
    showAnimationDuration: 300,
    hideAnimationDuration: 300,
  });
  const opened = vi.fn();
  const destroyed = vi.fn();
  viewer.on("openingAnimationEnd", opened);
  viewer.on("destroy", destroyed);
  viewer.init();

  return { viewer, opened, destroyed };
};

it("destroys during opening without finishing the opening callback or retaining animations", async () => {
  const { viewer, opened, destroyed } = createViewer();
  expect(viewer.opener.isOpening).toBe(true);
  expect(viewer.animations.activeAnimations.length).toBeGreaterThan(0);
  const bindWindowEvent = vi.spyOn(window, "addEventListener");

  viewer.destroy();
  viewer.destroy();

  expect(destroyed).toHaveBeenCalledOnce();
  expect(viewer.element?.isConnected).toBe(false);
  expect(viewer.animations.activeAnimations).toHaveLength(0);
  await vi.runAllTimersAsync();
  expect(opened).not.toHaveBeenCalled();
  expect(bindWindowEvent).not.toHaveBeenCalled();
  expect(destroyed).toHaveBeenCalledOnce();
});

it.each(["resolution", "timeout"])(
  "does not restart opening after thumbnail decode %s",
  async (settlement) => {
    const decoding = Promise.withResolvers<void>();
    const decode = vi.fn(() => decoding.promise);
    const originalDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
    Object.defineProperty(HTMLImageElement.prototype, "decode", {
      configurable: true,
      value: decode,
    });
    const viewer = new PhotoSwipe({
      dataSource: [
        {
          src: "https://images.example/image.png",
          msrc: "https://images.example/thumb.png",
          width: 640,
          height: 480,
        },
      ],
      showAnimationDuration: 300,
    });
    const opened = vi.fn();
    const destroyed = vi.fn();
    viewer.on("openingAnimationEnd", opened);
    viewer.on("destroy", destroyed);

    try {
      viewer.init();
      expect(decode).toHaveBeenCalled();
      expect(viewer.animations.activeAnimations).toHaveLength(0);
      viewer.destroy();
      expect(destroyed).toHaveBeenCalledOnce();
      if (settlement === "resolution") {
        await vi.advanceTimersByTimeAsync(50);
        decoding.resolve();
      }
      await vi.runAllTimersAsync();
      expect(opened).not.toHaveBeenCalled();
      expect(viewer.animations.activeAnimations).toHaveLength(0);
      expect(viewer.element?.isConnected).toBe(false);
    } finally {
      viewer.destroy();
      if (originalDecode)
        Object.defineProperty(HTMLImageElement.prototype, "decode", originalDecode);
      else Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
    }
  },
);

it("preserves animated close and supports immediate destruction while closing", async () => {
  const normal = createViewer();
  await vi.runAllTimersAsync();
  expect(normal.opened).toHaveBeenCalledOnce();
  normal.viewer.close();
  expect(normal.destroyed).not.toHaveBeenCalled();
  expect(normal.viewer.element?.isConnected).toBe(true);
  await vi.runAllTimersAsync();
  expect(normal.destroyed).toHaveBeenCalledOnce();

  const interrupted = createViewer();
  await vi.runAllTimersAsync();
  interrupted.viewer.close();
  await vi.advanceTimersByTimeAsync(30);
  interrupted.viewer.destroy();
  expect(interrupted.destroyed).toHaveBeenCalledOnce();
  expect(interrupted.viewer.element?.isConnected).toBe(false);
  expect(interrupted.viewer.animations.activeAnimations).toHaveLength(0);
  await vi.runAllTimersAsync();
  expect(interrupted.destroyed).toHaveBeenCalledOnce();
});
