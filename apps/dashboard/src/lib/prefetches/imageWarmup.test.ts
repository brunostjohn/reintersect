// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect, Fiber, TestClock } from "effect";
import { afterEach, expect, vi } from "vitest";
import { makeImageWarmup } from "./imageWarmup";

const images: HTMLImageElement[] = [];
const createElement = document.createElement.bind(document);

const trackImages = () => {
  vi.spyOn(document, "createElement").mockImplementation((tag) => {
    const element = createElement(tag);
    if (element instanceof HTMLImageElement) images.push(element);
    return element;
  });
};

afterEach(() => {
  vi.restoreAllMocks();
  images.splice(0);
});

it.effect("deduplicates concurrent and completed warmups across callers", () =>
  Effect.gen(function* () {
    trackImages();
    const warmImages = yield* makeImageWarmup;

    const warm = (src: string) =>
      warmImages({ images: [{ src }], viewportWidth: 1200, pixelRatio: 1 });
    const first = yield* Effect.fork(warm("https://example.com/shared.png"));
    const second = yield* Effect.fork(warm("https://example.com/shared.png"));

    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(1)));
    images[0]?.dispatchEvent(new Event("load"));
    yield* Fiber.join(first);
    yield* Fiber.join(second);
    yield* warm("https://example.com/shared.png");
    expect(images).toHaveLength(1);
  }),
);

it.effect("bounds concurrent downloads and preserves browser picture selection", () =>
  Effect.gen(function* () {
    trackImages();
    const warmImages = yield* makeImageWarmup;
    const task = yield* Effect.fork(
      warmImages({
        images: Array.from({ length: 6 }, (_, index) => ({
          src: `https://example.com/${index}.webp`,
          sizes: "200px",
          sources: [{ type: "image/avif", srcset: `https://example.com/${index}.avif 400w` }],
        })),
        viewportWidth: 800,
        pixelRatio: 2,
      }),
    );
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(4)));
    expect(images[0]?.parentElement?.querySelector("source")?.getAttribute("sizes")).toBe("200px");
    expect(images[0]?.parentElement?.querySelector("source")?.getAttribute("type")).toBe(
      "image/avif",
    );
    expect(document.querySelector("picture")).toBeNull();
    images.slice().forEach((image) => {
      image.dispatchEvent(new Event("load"));
    });
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(6)));
    images.slice(4).forEach((image) => {
      image.dispatchEvent(new Event("load"));
    });
    yield* Fiber.join(task);
  }),
);

it.effect("releases a stalled download after the timeout", () =>
  Effect.gen(function* () {
    trackImages();
    const warmImages = yield* makeImageWarmup;

    const warm = (src: string) =>
      warmImages({ images: [{ src }], viewportWidth: 1200, pixelRatio: 1 });
    const task = yield* Effect.fork(warm("https://example.com/stalled.png"));
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(1)));
    yield* TestClock.adjust("31 seconds");
    yield* Fiber.join(task);
    expect(images[0]?.getAttribute("src")).toBeNull();
    expect(images[0]?.onload).toBeNull();
  }),
);

it.effect("failed downloads can be tried again after the short backoff", () =>
  Effect.gen(function* () {
    trackImages();
    const warmImages = yield* makeImageWarmup;
    const options = {
      images: [{ src: "https://example.com/retry.png" }],
      viewportWidth: 1200,
      pixelRatio: 1,
    };
    const first = yield* Effect.fork(warmImages(options));
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(1)));
    images[0]?.dispatchEvent(new Event("error"));
    yield* Fiber.join(first);
    yield* warmImages(options);
    expect(images).toHaveLength(1);
    yield* TestClock.adjust("6 seconds");
    const retry = yield* Effect.fork(warmImages(options));
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(2)));
    images[1]?.dispatchEvent(new Event("load"));
    yield* Fiber.join(retry);
  }),
);

it.effect("keeps fixed URLs deduplicated across viewport and pixel-ratio changes", () =>
  Effect.gen(function* () {
    trackImages();
    const warmImages = yield* makeImageWarmup;
    const image = { src: "https://avatar.vercel.sh/resize" };
    const first = yield* Effect.fork(
      warmImages({ images: [image], viewportWidth: 1200, pixelRatio: 1 }),
    );
    yield* Effect.promise(() => vi.waitFor(() => expect(images).toHaveLength(1)));
    images[0]?.dispatchEvent(new Event("load"));
    yield* Fiber.join(first);
    yield* Effect.forEach(
      Array.from({ length: 30 }, (_, index) => index),
      (index) => warmImages({ images: [image], viewportWidth: 1201 + index, pixelRatio: 2 }),
    );
    expect(images).toHaveLength(1);
  }),
);
