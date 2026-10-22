import { afterEach, describe, expect, it, vi } from "vitest";
import { fitLine } from "./lineFit";

const CHAR_PX = 55;

const STAGE = vi.hoisted(() => ({ resize: (): void => undefined, width: 400 }));

vi.mock("#render/fonts.ts", () => ({ waitForPassportFonts: () => new Promise(() => undefined) }));

vi.stubGlobal(
  "ResizeObserver",
  class ManualResizeObserver {
    constructor(callback: () => void) {
      STAGE.resize = callback;
    }

    observe() {
      return undefined;
    }

    disconnect() {
      STAGE.resize = () => undefined;
    }
  },
);

vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
  callback(0);

  return 1;
});

const LAYOUT = {
  getBoundingClientRect(this: HTMLElement) {
    const width = this.tagName === "H1" ? STAGE.width : (this.textContent?.length ?? 0) * CHAR_PX;

    return { width } as DOMRect;
  },
};

const heading = () => {
  const element = document.createElement("h1");

  element.style.fontSize = "100px";
  document.body.append(element);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    LAYOUT.getBoundingClientRect,
  );

  return element;
};

const fitOf = (element: HTMLElement) => element.style.getPropertyValue("--line-fit");

afterEach(() => {
  document.body.replaceChildren();
  STAGE.width = 400;
  vi.restoreAllMocks();
});

describe("fitLine", () => {
  it("caps the size so the whole name, spaces included, fits on one line", () => {
    const element = heading();

    fitLine("Bruno St John")(element);

    expect(fitOf(element)).toBe("54px");
    expect(element.childElementCount).toBe(0);
  });

  it("leaves the size alone while the heading has no width", () => {
    const element = heading();

    STAGE.width = 0;
    fitLine("Aman Ganapathy")(element);

    expect(fitOf(element)).toBe("");
  });

  it("fits again when the heading resizes and stops once detached", () => {
    const element = heading();
    const detach = fitLine("Aman Ganapathy")(element);

    STAGE.width = 600;
    STAGE.resize();

    expect(fitOf(element)).toBe("76px");

    detach();
    STAGE.width = 300;
    STAGE.resize();

    expect(fitOf(element)).toBe("76px");
  });
});
