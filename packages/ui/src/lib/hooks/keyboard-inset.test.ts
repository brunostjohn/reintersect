import { afterEach, describe, expect, it, vi } from "vitest";
import { KeyboardInset } from "./keyboard-inset.svelte";

interface ViewportOptions {
  height: number;
  innerHeight?: number;
  offsetTop?: number;
  scale?: number;
}

const setViewport = ({ height, innerHeight = 844, offsetTop = 0, scale = 1 }: ViewportOptions) => {
  vi.stubGlobal("innerHeight", innerHeight);
  vi.stubGlobal("visualViewport", {
    addEventListener: vi.fn(),
    height,
    offsetTop,
    scale,
  });
};

afterEach(() => vi.unstubAllGlobals());

describe("KeyboardInset", () => {
  it("measures the obscured layout viewport", () => {
    setViewport({ height: 544, offsetTop: 50 });

    expect(new KeyboardInset().current).toBe(250);
  });

  it("keeps full scroll range while the visual viewport pans", () => {
    setViewport({ height: 544, offsetTop: 300 });

    expect(new KeyboardInset().current).toBe(0);
    expect(new KeyboardInset().scrollPadding).toBe(300);
    expect(new KeyboardInset().viewportOffsetTop).toBe(300);
  });

  it("does not treat pinch zoom as a keyboard", () => {
    setViewport({ height: 422, offsetTop: 100, scale: 2 });

    expect(new KeyboardInset().current).toBe(0);
    expect(new KeyboardInset().scrollPadding).toBe(0);
    expect(new KeyboardInset().viewportOffsetTop).toBe(0);
  });

  it("does not add an inset when both viewports resize", () => {
    setViewport({ height: 544, innerHeight: 544 });

    expect(new KeyboardInset().current).toBe(0);
    expect(new KeyboardInset().scrollPadding).toBe(0);
  });

  it("returns zero for an inactive visual viewport", () => {
    setViewport({ height: 0, scale: 0 });

    expect(new KeyboardInset().current).toBe(0);
  });
});
