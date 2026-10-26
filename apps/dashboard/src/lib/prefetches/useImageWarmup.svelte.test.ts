import { cleanup, render } from "@testing-library/svelte";
import { Effect } from "effect";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import ImageWarmupHarness from "./ImageWarmupHarness.test.svelte";

const warm = vi.hoisted(() => vi.fn());

vi.mock("./imageWarmup", () => ({
  warmImages: (options: unknown) => Effect.sync(() => warm(options)),
}));

const viewport = $state({ width: 1200, ratio: 1 });

vi.mock("svelte/reactivity/window", () => ({
  innerWidth: {
    get current() {
      return viewport.width;
    },
  },
  devicePixelRatio: {
    get current() {
      return viewport.ratio;
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  warm.mockClear();
  viewport.width = 1200;
  viewport.ratio = 1;
});

test("warms immediately and coalesces a resize burst into the final viewport", async () => {
  vi.useFakeTimers();
  const images = [
    { src: "https://example.com/banner.webp", srcset: "https://example.com/banner.webp 512w" },
  ];
  render(ImageWarmupHarness, { images });
  await tick();
  expect(warm).toHaveBeenCalledExactlyOnceWith({ images, viewportWidth: 1200, pixelRatio: 1 });

  for (const width of [1201, 1202, 1203]) {
    viewport.width = width;
    await tick();
    await vi.advanceTimersByTimeAsync(100);
  }
  viewport.ratio = 2;
  await tick();
  await vi.advanceTimersByTimeAsync(249);
  expect(warm).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(warm).toHaveBeenCalledTimes(2);
  expect(warm).toHaveBeenLastCalledWith({ images, viewportWidth: 1203, pixelRatio: 2 });
});
