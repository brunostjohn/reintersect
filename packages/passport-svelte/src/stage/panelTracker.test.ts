// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPanelTracker } from "./panelTracker";

interface Layout {
  readonly parent: Element | null;
  readonly left: number;
  readonly top: number;
  readonly width?: number;
  readonly height?: number;
  readonly border?: number;
}

const laidOut = (element: HTMLElement, layout: Layout) => {
  const values = {
    offsetParent: layout.parent,
    offsetLeft: layout.left,
    offsetTop: layout.top,
    offsetWidth: layout.width ?? 0,
    offsetHeight: layout.height ?? 0,
    clientLeft: layout.border ?? 0,
    clientTop: layout.border ?? 0,
  };

  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(element, key, { configurable: true, get: () => value });
  }

  return element;
};

const stageWith = (canvasLeft: number) => {
  const stage = laidOut(document.createElement("div"), { parent: null, left: 0, top: 0 });
  const canvas = laidOut(document.createElement("canvas"), {
    parent: stage,
    left: canvasLeft,
    top: 0,
    width: 1280,
    height: 800,
  });
  const panel = laidOut(document.createElement("section"), {
    parent: stage,
    left: 56,
    top: 250,
    width: 380,
    height: 300,
  });
  const onChange = vi.fn();
  const tracker = createPanelTracker({ canvas: () => canvas, onChange });

  return { stage, panel, onChange, tracker };
};

vi.stubGlobal(
  "ResizeObserver",
  class SilentResizeObserver {
    observe() {
      return undefined;
    }

    disconnect() {
      return undefined;
    }
  },
);

afterEach(() => {
  vi.clearAllMocks();
});

describe("createPanelTracker", () => {
  it("measures the panel against the canvas from layout offsets and reports changes once", () => {
    const { panel, onChange, tracker } = stageWith(0);

    tracker.attach(panel);
    tracker.measure();

    expect(tracker.box()).toEqual({ left: 56, top: 250, right: 436, bottom: 550 });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("subtracts the canvas position within the stage", () => {
    const { panel, tracker } = stageWith(16);

    tracker.attach(panel);

    expect(tracker.box()).toEqual({ left: 40, top: 250, right: 420, bottom: 550 });
  });

  it("keeps the last box after the panel leaves and ignores hidden panels", () => {
    const { stage, panel, tracker } = stageWith(0);
    const detach = tracker.attach(panel);

    detach?.();
    tracker.attach(laidOut(document.createElement("div"), { parent: stage, left: 0, top: 0 }));

    expect(tracker.box()).toEqual({ left: 56, top: 250, right: 436, bottom: 550 });
  });
});
