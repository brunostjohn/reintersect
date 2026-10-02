import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./ChainStepHarness.test.svelte";

interface MotionCall {
  keyframes: Keyframe[];
  animation: { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null };
}

const motions: MotionCall[] = [];

const LINE_PX = 20;

const trigger = () => screen.getByRole("button", { name: /Edited anchor\.ts/ });
const detailLines = () => document.querySelectorAll("[data-detail-line]");
const heightMotions = () => motions.filter(({ keyframes }) => "height" in (keyframes[0] ?? {}));
const rail = () => document.querySelector("span[aria-hidden='true'].absolute");

beforeEach(() => {
  motions.length = 0;
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value(keyframes: Keyframe[]) {
      const animation = { cancel: vi.fn(), onfinish: null };

      motions.push({ keyframes, animation });

      return animation;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return this.querySelectorAll("[data-detail-line]").length * LINE_PX;
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
  Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
});

describe("ChainStep motion", () => {
  it("measures the detail with its content in place when it opens", async () => {
    render(Harness, { lines: 3 });

    await fireEvent.click(trigger());

    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(heightMotions().map(({ keyframes }) => keyframes.map(({ height }) => height))).toEqual([
      ["0px", "60px"],
    ]);
  });

  it("keeps the detail until the closing height animation ends", async () => {
    render(Harness, { lines: 2 });

    await fireEvent.click(trigger());
    await fireEvent.click(trigger());

    const closing = heightMotions().at(-1);

    expect(closing?.keyframes.at(-1)?.height).toBe("0px");
    expect(detailLines()).toHaveLength(2);

    closing?.animation.onfinish?.();
    flushSync();

    expect(detailLines()).toHaveLength(0);
  });

  it("does not animate a step created open, and animates when it closes", async () => {
    const view = render(Harness, { open: true });

    expect(heightMotions()).toHaveLength(0);
    expect(detailLines()).toHaveLength(2);

    await view.rerender({ open: false });

    expect(heightMotions().map(({ keyframes }) => keyframes.at(-1)?.height)).toEqual(["0px"]);
  });

  it("mounts the detail closed when the step closed before it could expand", async () => {
    const view = render(Harness, { expandable: false, open: true });

    await view.rerender({ open: false });
    await view.rerender({ expandable: true });

    const detail = document.getElementById(trigger().getAttribute("aria-controls") ?? "");

    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(detail?.hidden).toBe(true);
    expect(detail?.dataset.state).toBe("closed");
    expect(detailLines()).toHaveLength(0);
    expect(heightMotions()).toHaveLength(0);
  });

  it("points the trigger at the detail it controls", () => {
    render(Harness, {});

    const controls = trigger().getAttribute("aria-controls");

    expect(controls).not.toBeNull();
    expect(document.getElementById(controls ?? "")).not.toBeNull();
  });
});

describe("ChainStep rail", () => {
  it("draws the rail in when a step stops being the last one", async () => {
    const view = render(Harness, { isLast: true });

    expect(rail()).toBeNull();

    await view.rerender({ isLast: false });

    expect(rail()?.classList.contains("animate-chain-rail-draw")).toBe(true);
  });

  it("shows the rail without drawing it for a step mounted with a step after it", () => {
    render(Harness, { isLast: false });

    expect(rail()).not.toBeNull();
    expect(rail()?.classList.contains("animate-chain-rail-draw")).toBe(false);
  });
});
