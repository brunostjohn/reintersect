import PhotoSwipe from "photoswipe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bindCornerMorph, thumbCornerRadii } from "./cornerMorph.ts";
import { bindLightboxAttribute } from "./lightboxAttribute.ts";
import {
  bindCroppedThumbBounds,
  bindDomSlides,
  revealSlideImage,
  thumbCrop,
} from "./slideContent.ts";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clearTimeout(frame));
});
afterEach(() => {
  vi.unstubAllGlobals();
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

it("disposes DOM slides on contentDestroy, refresh and viewer destroy", async () => {
  const teardowns = [vi.fn(), vi.fn()];
  const connectedAtMount: boolean[] = [];
  const mounts = teardowns.map((teardown, index) =>
    vi.fn((host: HTMLElement) => {
      connectedAtMount.push(host.isConnected);
      host.append(Object.assign(document.createElement("section"), { id: `slide-${index}` }));
      return teardown;
    }),
  );
  const viewer = new PhotoSwipe({
    dataSource: mounts.map((mountSlide) => ({ type: "dom", width: 960, height: 540, mountSlide })),
    showHideAnimationType: "none",
    preload: [0, 0],
  });
  const domSlides = bindDomSlides(viewer);

  viewer.init();
  await vi.runAllTimersAsync();
  expect(mounts[0]).toHaveBeenCalledOnce();
  expect(viewer.currSlide?.content.element?.querySelector("#slide-0")).not.toBeNull();
  expect(viewer.currSlide?.isZoomable()).toBe(false);
  expect(viewer.currSlide?.content.usePlaceholder()).toBe(true);

  domSlides.refresh(0);
  expect(teardowns[0]).toHaveBeenCalledOnce();
  expect(mounts[0]).toHaveBeenCalledTimes(2);

  viewer.destroy();
  domSlides.dispose();
  expect(teardowns[0]).toHaveBeenCalledTimes(2);
  expect(connectedAtMount.length).toBeGreaterThan(0);
  expect(connectedAtMount.every(Boolean)).toBe(true);
});

it("shows the card snapshot image while the opening DOM slide waits to mount", async () => {
  const mountSlide = vi.fn((host: HTMLElement) => {
    expect(host.isConnected).toBe(true);
    host.append(document.createElement("section"));
    return () => undefined;
  });
  const viewer = new PhotoSwipe({
    dataSource: [
      { type: "dom", width: 960, height: 540, mountSlide, placeholderSrc: "blob:snapshot" },
    ],
    showHideAnimationType: "fade",
    showAnimationDuration: 300,
  });
  bindDomSlides(viewer);

  viewer.init();

  const slideHost = viewer.currSlide?.content.element;
  expect(viewer.opener.isOpening).toBe(true);
  expect(mountSlide).not.toHaveBeenCalled();
  expect(slideHost?.querySelector<HTMLImageElement>("img.pswp-dom-placeholder")?.src).toBe(
    "blob:snapshot",
  );
  await vi.runAllTimersAsync();
  expect(mountSlide).toHaveBeenCalledOnce();
  expect(slideHost?.querySelector(".pswp-dom-placeholder")).toBeNull();
  expect(slideHost?.querySelector("section")).not.toBeNull();
  viewer.destroy();
});

it("clones the card's rendered slide when a DOM slide has no snapshot image", async () => {
  const cardSlide = document.createElement("div");
  cardSlide.append(Object.assign(document.createElement("p"), { textContent: "Slide 1" }));
  const mountSlide = vi.fn(() => () => undefined);
  const viewer = new PhotoSwipe({
    dataSource: [{ type: "dom", width: 960, height: 540, mountSlide, snapshot: cardSlide }],
    showHideAnimationType: "fade",
    showAnimationDuration: 300,
  });
  bindDomSlides(viewer);

  viewer.init();

  const host = viewer.currSlide?.content.element;
  expect(host?.textContent).toBe("Slide 1");
  expect(host?.firstElementChild).not.toBe(cardSlide);
  await vi.runAllTimersAsync();
  expect(mountSlide).toHaveBeenCalledOnce();
  expect(host?.textContent).toBe("");
  viewer.destroy();
});

it("fades a decoded page in over its placeholder without rebuilding the slide", async () => {
  const viewer = new PhotoSwipe({
    dataSource: [{ src: "blob:snapshot", msrc: "blob:snapshot", width: 600, height: 800 }],
    showHideAnimationType: "none",
  });
  viewer.init();
  await vi.runAllTimersAsync();
  const container = viewer.currSlide?.container;
  const previous = viewer.currSlide?.content.element;
  const image = new Image();
  image.src = "blob:page";

  revealSlideImage({
    pswp: viewer,
    index: 0,
    image,
    data: { src: "blob:page", width: 1200, height: 1600 },
  });

  expect(viewer.currSlide?.container).toBe(container);
  expect(viewer.currSlide?.content.element).toBe(image);
  expect(image.classList.contains("image-gallery-reveal")).toBe(true);
  expect(previous?.isConnected).toBe(true);
  image.dispatchEvent(new Event("animationend"));
  expect(previous?.isConnected).toBe(false);
  expect(image.classList.contains("image-gallery-reveal")).toBe(false);
  expect(image.isConnected).toBe(true);
  viewer.destroy();
});

it("aligns cropped document thumbnails to the top of the card", () => {
  const thumbnail = document.createElement("img");
  thumbnail.getBoundingClientRect = () => ({
    x: 10,
    y: 20,
    left: 10,
    top: 20,
    right: 310,
    bottom: 220,
    width: 300,
    height: 200,
    toJSON: () => ({}),
  });
  const viewer = new PhotoSwipe({
    dataSource: [{ src: "blob:page", width: 600, height: 800, thumbCropped: true }],
    showHideAnimationType: "none",
  });
  bindCroppedThumbBounds({ pswp: viewer, thumbnail: () => thumbnail });
  viewer.init();

  expect(viewer.getThumbBounds()).toEqual({ x: 10, y: 20, w: 300 });
  expect(thumbCrop(thumbnail, { width: 600, height: 800, thumbCropped: true })).toEqual({
    x: 10,
    y: 20,
    w: 300,
    innerRect: { x: 0, y: 0, w: 300, h: 200 },
  });
  viewer.destroy();
});

const coverThumbnail = (objectPosition: string) => {
  const thumbnail = document.createElement("img");
  Object.assign(thumbnail.style, { objectFit: "cover", objectPosition });
  document.body.append(thumbnail);
  thumbnail.getBoundingClientRect = () => rect(100, 40, 200, 300);
  return thumbnail;
};

it.each([
  ["50% 50%", { x: 0, y: 40, w: 400, innerRect: { x: -100, y: 0, w: 200, h: 300 } }],
  ["0% 0%", { x: 100, y: 40, w: 400, innerRect: { x: 0, y: 0, w: 200, h: 300 } }],
])("crops a cover photo thumbnail at its object position %s", (objectPosition, bounds) => {
  const thumbnail = coverThumbnail(objectPosition);
  const viewer = new PhotoSwipe({
    dataSource: [{ src: "blob:photo", width: 1200, height: 900 }],
    showHideAnimationType: "none",
  });
  bindCroppedThumbBounds({ pswp: viewer, thumbnail: () => thumbnail });
  viewer.init();

  expect(viewer.getThumbBounds()).toEqual({ x: bounds.x, y: bounds.y, w: bounds.w });
  expect(thumbCrop(thumbnail, { width: 1200, height: 900 })).toEqual(bounds);
  viewer.destroy();
  thumbnail.remove();
});

it("leaves an uncropped photo thumbnail to PhotoSwipe", () => {
  const thumbnail = coverThumbnail("50% 50%");
  thumbnail.getBoundingClientRect = () => rect(100, 40, 400, 300);
  const viewer = new PhotoSwipe({
    dataSource: [{ src: "blob:photo", width: 1200, height: 900 }],
    showHideAnimationType: "none",
  });
  bindCroppedThumbBounds({ pswp: viewer, thumbnail: () => thumbnail });
  viewer.init();

  expect(viewer.getThumbBounds()?.innerRect).toBeUndefined();
  viewer.destroy();
  thumbnail.remove();
});

const rect = (left: number, top: number, width: number, height: number) => ({
  x: left,
  y: top,
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
  toJSON: () => ({}),
});

it("zooms the page through a persistent rounded crop window without re-attaching the slide", async () => {
  const card = document.createElement("div");
  Object.assign(card.style, {
    overflowX: "hidden",
    overflowY: "hidden",
    borderTopLeftRadius: "12px",
    borderTopRightRadius: "12px",
    borderBottomRightRadius: "12px",
    borderBottomLeftRadius: "12px",
  });
  const thumbnail = document.createElement("button");
  const snapshot = document.createElement("img");
  thumbnail.append(snapshot);
  card.append(thumbnail);
  document.body.append(card);
  card.getBoundingClientRect = () => rect(0, 0, 300, 250);
  thumbnail.getBoundingClientRect = () => rect(0, 50, 300, 200);
  const cancel = vi.fn();
  const animate = vi.fn((_keyframes: Keyframe[], _timing: KeyframeAnimationOptions) => ({
    cancel,
  }));
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });

  try {
    const viewer = new PhotoSwipe({
      dataSource: [
        { src: "blob:page", msrc: "blob:page", width: 600, height: 800, thumbCropped: true },
      ],
      getViewportSizeFn: () => ({ x: 1000, y: 800 }),
      showHideAnimationType: "zoom",
      showAnimationDuration: 280,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
    bindCroppedThumbBounds({ pswp: viewer, thumbnail: () => thumbnail });
    bindCornerMorph({ pswp: viewer, thumbnail: () => thumbnail });
    const zoomWrapParent = () => viewer.currSlide?.container.parentElement;
    const atStart = vi.fn(() => {
      const content = zoomWrapParent();
      const cornerWindow = content?.parentElement;
      return {
        content: content?.className,
        window: cornerWindow?.className,
        holder: cornerWindow?.parentElement === viewer.currSlide?.holderElement,
        transform: cornerWindow?.style.transform,
        borderRadius: cornerWindow?.style.borderRadius,
        contentTransform: content?.style.transform,
        snapshot: snapshot.style.visibility,
      };
    });
    viewer.on("openingAnimationStart", atStart);

    viewer.init();
    const wrappedAtInit = zoomWrapParent();
    expect(wrappedAtInit?.className).toBe("pswp-corner-content");
    expect(wrappedAtInit?.style.pointerEvents).toBe("none");
    expect(wrappedAtInit?.parentElement?.style.pointerEvents).toBe("none");
    expect(wrappedAtInit?.parentElement?.style.transform).toBe(
      "translate(0px, 50px) scale(0.3, 0.25)",
    );
    expect(snapshot.style.visibility).toBe("");
    expect(viewer.currSlide?.container.style.pointerEvents).toBe("auto");
    await vi.advanceTimersByTimeAsync(300);
    expect(atStart).toHaveReturnedWith({
      content: "pswp-corner-content",
      window: "pswp-corner-window",
      holder: true,
      transform: "translate(0px, 50px) scale(0.3, 0.25)",
      borderRadius: "0px 0px 40px 40px / 0px 0px 48px 48px",
      contentTransform: `scale(${1 / 0.3}, 4) translate(0px, -50px)`,
      snapshot: "",
    });
    expect(snapshot.style.visibility).toBe("hidden");
    const keyframesOn = (layer: string, property: string) =>
      animate.mock.calls.find(([keyframes], index) => {
        const element = animate.mock.contexts[index];
        return (
          element instanceof HTMLElement &&
          element.className === layer &&
          property in (keyframes[0] ?? {})
        );
      });
    const windowCall = keyframesOn("pswp-corner-window", "transform");
    const cornersCall = keyframesOn("pswp-corner-window", "borderRadius");
    const contentCall = keyframesOn("pswp-corner-content", "transform");
    expect(windowCall?.[1]).toEqual({ duration: 280, easing: "linear", fill: "forwards" });
    expect(windowCall?.[0].at(0)).toEqual({
      offset: 0,
      transform: "translate(0px, 50px) scale(0.3, 0.25)",
    });
    expect(windowCall?.[0].at(-1)).toEqual({
      offset: 1,
      transform: "translate(200px, 0px) scale(0.6, 1)",
    });
    expect(cornersCall?.[0].at(0)).toEqual({
      offset: 0,
      borderRadius: "0px 0px 40px 40px / 0px 0px 48px 48px",
    });
    expect(cornersCall?.[0].at(-1)).toEqual({
      offset: 1,
      borderRadius: "0px 0px 0px 0px / 0px 0px 0px 0px",
    });
    expect(contentCall?.[0].at(0)).toEqual({
      offset: 0,
      transform: `scale(${1 / 0.3}, 4) translate(0px, -50px)`,
    });
    expect(contentCall?.[0].at(-1)).toEqual({
      offset: 1,
      transform: `scale(${1 / 0.6}, 1) translate(-200px, 0px)`,
    });
    const cornerWindow = document.querySelector<HTMLElement>(".pswp-corner-window");

    await vi.runAllTimersAsync();
    expect(cancel).toHaveBeenCalled();
    expect(zoomWrapParent()).toBe(wrappedAtInit);
    expect(document.querySelectorAll(".pswp-corner-window")).toHaveLength(1);
    expect(cornerWindow?.style.transform).toBe("");
    expect(cornerWindow?.style.borderRadius).toBe("");
    expect(wrappedAtInit?.style.transform).toBe("");
    expect(snapshot.style.visibility).toBe("");

    const atClose = vi.fn(() => zoomWrapParent());
    viewer.on("closingAnimationStart", atClose);
    viewer.close();
    await vi.advanceTimersByTimeAsync(40);
    expect(atClose).toHaveReturnedWith(wrappedAtInit);
    expect(snapshot.style.visibility).toBe("hidden");
    viewer.destroy();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});

it("reads only the card corners that coincide with the page crop", () => {
  const card = document.createElement("div");
  Object.assign(card.style, {
    overflowX: "hidden",
    overflowY: "hidden",
    borderBottomRightRadius: "12px",
    borderBottomLeftRadius: "12px",
    borderTopLeftRadius: "12px",
  });
  const thumbnail = document.createElement("button");
  card.append(thumbnail);
  document.body.append(card);
  card.getBoundingClientRect = () => rect(0, 0, 300, 250);
  thumbnail.getBoundingClientRect = () => rect(0, 50, 300, 200);

  expect(thumbCornerRadii(thumbnail)).toEqual([0, 0, 12, 12]);
});

it("leaves the card snapshot and corner window alone when the viewer fades", async () => {
  const thumbnail = document.createElement("img");
  thumbnail.style.borderTopLeftRadius = "8px";
  document.body.append(thumbnail);
  const animate = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });

  try {
    const viewer = new PhotoSwipe({
      dataSource: [{ src: "blob:image", width: 600, height: 400 }],
      getViewportSizeFn: () => ({ x: 1000, y: 800 }),
      showHideAnimationType: "fade",
      showAnimationDuration: 150,
    });
    bindCornerMorph({ pswp: viewer, thumbnail: () => thumbnail });
    const hidden = vi.fn(() => thumbnail.style.visibility);
    viewer.on("openingAnimationStart", hidden);
    viewer.init();
    await vi.runAllTimersAsync();

    expect(hidden).toHaveReturnedWith("");
    expect(thumbnail.style.visibility).toBe("");
    expect(animate).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLElement>(".pswp-corner-window")?.style.transform).toBe("");
    viewer.destroy();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});

it("marks the document open, then closing, and clears it once the viewer is destroyed", async () => {
  const viewer = new PhotoSwipe({
    dataSource: [{ src: "blob:image", width: 600, height: 400 }],
    showHideAnimationType: "fade",
    showAnimationDuration: 150,
    hideAnimationDuration: 150,
  });
  const destroyed = vi.fn(() => document.documentElement.dataset.lightbox);
  bindLightboxAttribute(viewer);
  viewer.on("destroy", destroyed);

  viewer.init();
  expect(document.documentElement.dataset.lightbox).toBe("open");
  await vi.runAllTimersAsync();
  expect(document.documentElement.dataset.lightbox).toBe("open");

  viewer.close();
  expect(document.documentElement.dataset.lightbox).toBe("closing");
  await vi.runAllTimersAsync();
  expect(destroyed).toHaveBeenCalledOnce();
  expect(document.documentElement.dataset.lightbox).toBeUndefined();
});

it("lowers the viewer host below the page chrome only while it opens", async () => {
  const host = document.createElement("div");
  host.className = "image-gallery-host";
  const container = document.createElement("div");
  host.append(container);
  document.body.append(host);
  const viewer = new PhotoSwipe({
    appendToEl: container,
    dataSource: [{ src: "blob:image", width: 600, height: 400 }],
    showHideAnimationType: "fade",
    showAnimationDuration: 150,
  });
  bindLightboxAttribute(viewer);
  const atEnd = vi.fn(() => host.hasAttribute("data-opening"));
  viewer.on("openingAnimationEnd", atEnd);

  viewer.init();
  expect(host.hasAttribute("data-opening")).toBe(true);
  await vi.runAllTimersAsync();
  expect(atEnd).toHaveReturnedWith(false);
  expect(host.hasAttribute("data-opening")).toBe(false);
  viewer.destroy();
});
