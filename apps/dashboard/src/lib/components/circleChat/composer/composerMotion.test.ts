import type { TransitionConfig } from "svelte/transition";
import { describe, expect, it } from "vitest";
import { openThenFade } from "./composerMotion";

const HEIGHT_PX = 80;
const STEPS = Array.from({ length: 41 }, (_, index) => index / 40);

const node = { offsetHeight: HEIGHT_PX } as HTMLElement;

const frame = (config: TransitionConfig, t: number) => {
  const css = config.css?.(t, 1 - t) ?? "";
  const height = Number(/height: ([\d.e-]+)px/.exec(css)?.[1]);
  const opacity = Number(/opacity: ([\d.e-]+)/.exec(css)?.[1]);

  return { css, height, opacity };
};

describe("openThenFade", () => {
  it.each(["in", "out"] as const)(
    "never shows content while the rail is clipped (%s)",
    (direction) => {
      const config = openThenFade(node, undefined, { direction });
      const clippedFrames = STEPS.map((t) => frame(config, t)).filter(
        ({ height }) => height < HEIGHT_PX - 0.5,
      );

      expect(clippedFrames.length).toBeGreaterThan(0);
      expect(clippedFrames.every(({ opacity }) => opacity < 0.05)).toBe(true);
    },
  );

  it("settles fully open and visible", () => {
    const opened = frame(openThenFade(node, undefined, { direction: "in" }), 1);
    const closed = frame(openThenFade(node, undefined, { direction: "out" }), 0);

    expect(opened).toMatchObject({ height: HEIGHT_PX, opacity: 1 });
    expect(closed).toMatchObject({ height: 0, opacity: 0 });
  });
});
