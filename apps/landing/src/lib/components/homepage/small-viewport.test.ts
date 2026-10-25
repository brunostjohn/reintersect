import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lockSmallViewport } from "./small-viewport";

const viewport = { width: 390, smallHeight: 664 };

const resizeTo = (width: number, smallHeight: number) => {
  viewport.width = width;
  viewport.smallHeight = smallHeight;
  window.dispatchEvent(new Event("resize"));
};

const lockedUnit = () => document.documentElement.style.getPropertyValue("--locked-svh");

beforeEach(() => {
  viewport.width = 390;
  viewport.smallHeight = 664;
  vi.spyOn(window, "innerWidth", "get").mockImplementation(() => viewport.width);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function probeRect(
    this: HTMLElement,
  ) {
    const height = this.style.height === "100svh" ? viewport.smallHeight : 0;
    return new DOMRect(0, 0, 0, height);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty("--locked-svh");
});

describe("lockSmallViewport", () => {
  it("writes 1svh in pixels and leaves no probe behind", () => {
    const unlock = lockSmallViewport();

    expect(lockedUnit()).toBe("6.64px");
    expect(document.body.childElementCount).toBe(0);
    unlock();
  });

  it("keeps the unit when only the viewport height changes", () => {
    const unlock = lockSmallViewport();

    resizeTo(390, 744);

    expect(lockedUnit()).toBe("6.64px");
    unlock();
  });

  it("measures again when the width changes", () => {
    const unlock = lockSmallViewport();

    resizeTo(844, 340);

    expect(lockedUnit()).toBe("3.4px");
    unlock();
  });

  it("hands the unit back to the stylesheet when unlocked", () => {
    const unlock = lockSmallViewport();
    unlock();
    resizeTo(844, 340);

    expect(lockedUnit()).toBe("");
  });

  it("leaves the stylesheet value in place when the probe has no height", () => {
    viewport.smallHeight = 0;
    const unlock = lockSmallViewport();

    expect(lockedUnit()).toBe("");
    unlock();
  });
});
