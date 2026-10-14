import type { TransitionConfig } from "svelte/transition";
import { describe, expect, it } from "vitest";
import { blurReveal, nudgeArrive, nudgeLeave, nudgeStateIn } from "./agreedMotion.svelte";

const STEPS = Array.from({ length: 21 }, (_, index) => index / 20);
const LAYOUT_PROPERTY = /\b(height|width|margin|padding|top|left|right|bottom)\s*:/;

const node = { offsetHeight: 96 } as HTMLElement;

const frame = (config: TransitionConfig, t: number) => config.css?.(t, 1 - t) ?? "";

describe.each([
  ["nudgeArrive", nudgeArrive],
  ["nudgeLeave", nudgeLeave],
  ["blurReveal", blurReveal],
  ["nudgeStateIn", nudgeStateIn],
])("%s", (_name, transition) => {
  it("moves only transform, opacity and filter, so nothing around it reflows", () => {
    const config = transition(node);

    expect(STEPS.map((t) => frame(config, t)).filter((css) => LAYOUT_PROPERTY.test(css))).toEqual(
      [],
    );
  });

  it("rests fully visible with nothing applied", () => {
    expect(frame(transition(node), 1)).toMatch(/^opacity: 1;/);
    expect(frame(transition(node), 1)).not.toMatch(/blur\([1-9]/);
  });

  it("stays fast", () => {
    const { delay = 0, duration = 0 } = transition(node);

    expect(delay + duration).toBeLessThanOrEqual(300);
  });
});
