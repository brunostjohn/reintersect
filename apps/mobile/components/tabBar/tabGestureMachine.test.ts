/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type {
  TabGesturePoint,
  TabGestureState,
  TabReleaseOptions,
} from "@/components/tabBar/tabGestureMachine";
import {
  MENU_CLOSE_LINE,
  MENU_OPEN_LINE,
  releaseTabGesture,
  startTabGesture,
  stepTabGesture,
} from "@/components/tabBar/tabGestureMachine";

const X = 100;

const vertical = (ys: ReadonlyArray<number>) => ys.map((y): TabGesturePoint => ({ x: X, y }));

const modes = (state: TabGestureState, points: ReadonlyArray<TabGesturePoint>) =>
  points
    .reduce<ReadonlyArray<TabGestureState>>(
      (states, point) => states.concat(stepTabGesture(states.at(-1) ?? state, point)),
      [],
    )
    .map(({ mode }) => mode);

describe("startTabGesture", () => {
  it("tracks slots on a closed bar and rows on an open menu", () => {
    expect(startTabGesture({ x: X, y: 30, open: false })).toEqual({
      mode: "slots",
      extremeY: 30,
      anchorX: X,
    });
    expect(startTabGesture({ x: X, y: 30, open: true }).mode).toBe("menu");
  });
});

describe("stepTabGesture", () => {
  const fromMiddle = startTabGesture({ x: X, y: 30, open: false });
  const opened = startTabGesture({ x: X, y: 30, open: true });

  it("keeps tracking slots while the finger slides across the bar", () => {
    const sweep = [10, 80, 160, 240, 320].map(
      (x, index): TabGesturePoint => ({
        x,
        y: [32, 40, 20, 12, 6][index] ?? 30,
      }),
    );

    expect(modes(fromMiddle, sweep)).toEqual(sweep.map(() => "slots"));
  });

  it("opens the menu once the finger rises past the top of the bar", () => {
    expect(modes(fromMiddle, vertical([20, 10, MENU_OPEN_LINE, -40]))).toEqual([
      "slots",
      "slots",
      "menu",
      "menu",
    ]);
  });

  it("needs real upward travel when the touch starts at the top edge", () => {
    const fromTop = startTabGesture({ x: X, y: 6, open: false });

    expect(modes(fromTop, vertical([3, 0, -5]))).toEqual(["slots", "slots", "slots"]);
    expect(modes(fromTop, vertical([-6]))).toEqual(["menu"]);
  });

  it("closes again once the finger comes back down into the bar", () => {
    expect(modes(fromMiddle, vertical([-80, -20, 10, MENU_CLOSE_LINE, 40]))).toEqual([
      "menu",
      "menu",
      "menu",
      "slots",
      "slots",
    ]);
  });

  it("does not flicker while the finger hovers around the threshold", () => {
    const jitter = vertical([MENU_OPEN_LINE, 8, 2, 12, 0, 16, 4, 20]);

    expect(modes(fromMiddle, jitter)).toEqual(jitter.map(() => "menu"));
  });

  it("re-opens after closing only past the open line again", () => {
    expect(modes(fromMiddle, vertical([-40, MENU_CLOSE_LINE, 14, 8, MENU_OPEN_LINE]))).toEqual([
      "menu",
      "slots",
      "slots",
      "slots",
      "menu",
    ]);
  });

  it("sweeps across the tabs, onto the handle, up into the menu and back down", () => {
    const path: ReadonlyArray<TabGesturePoint> = [
      { x: 40, y: 30 },
      { x: 150, y: 30 },
      { x: 280, y: 28 },
      { x: 284, y: 2 },
      { x: 284, y: -120 },
      { x: 284, y: -10 },
      { x: 280, y: 30 },
      { x: 60, y: 30 },
    ];

    expect(modes(fromMiddle, path)).toEqual([
      "slots",
      "slots",
      "slots",
      "menu",
      "menu",
      "menu",
      "slots",
      "slots",
    ]);
  });

  it("keeps tracking rows while the finger drifts sideways above the bar", () => {
    const rows = [
      { x: X, y: -60 },
      { x: X + 120, y: -80 },
      { x: X - 90, y: -20 },
    ];

    expect(modes(fromMiddle, rows)).toEqual(["menu", "menu", "menu"]);
  });

  it("closes a menu that was already open with a swipe down off the bar", () => {
    expect(modes(opened, vertical([40, 48]))).toEqual(["menu", "menu"]);
    expect(modes(opened, vertical([50]))).toEqual(["slots"]);
  });

  it("closes a menu that was already open when the finger slides along the bar", () => {
    expect(modes(opened, [{ x: X + 10, y: 30 }])).toEqual(["menu"]);
    expect(modes(opened, [{ x: X + 16, y: 30 }])).toEqual(["slots"]);
  });

  it("closes a menu that was already open when the finger returns from the rows", () => {
    expect(modes(opened, vertical([-60, -10, MENU_CLOSE_LINE]))).toEqual(["menu", "menu", "slots"]);
  });
});

describe("releaseTabGesture", () => {
  const base: TabReleaseOptions = {
    mode: "slots",
    slot: -1,
    row: -1,
    landable: [true, true, true],
    currentSlot: 0,
    startedOpen: false,
    travelY: 0,
    velocityY: 0,
  };

  it("navigates when released over another tab", () => {
    expect(releaseTabGesture({ ...base, slot: 2 })).toEqual({ type: "tab", index: 2 });
  });

  it("stays put over the current tab, the handle or a missing destination", () => {
    expect(releaseTabGesture({ ...base, slot: 0 })).toEqual({ type: "stay" });
    expect(releaseTabGesture({ ...base, slot: 3 })).toEqual({ type: "stay" });
    expect(releaseTabGesture({ ...base, slot: 1, landable: [true, false, true] })).toEqual({
      type: "stay",
    });
  });

  it("runs the row under the finger in the menu", () => {
    expect(releaseTabGesture({ ...base, mode: "menu", row: 4 })).toEqual({ type: "row", index: 4 });
  });

  it("closes a menu the gesture opened when released over nothing", () => {
    expect(releaseTabGesture({ ...base, mode: "menu" })).toEqual({ type: "close" });
  });

  it("keeps a menu that was open before the gesture, unless flicked down", () => {
    const wasOpen = { ...base, mode: "menu" as const, startedOpen: true };

    expect(releaseTabGesture(wasOpen)).toEqual({ type: "stay" });
    expect(releaseTabGesture({ ...wasOpen, velocityY: 900 })).toEqual({ type: "close" });
  });

  it("commits the close when an open menu was collapsed back into the bar", () => {
    expect(releaseTabGesture({ ...base, startedOpen: true, slot: 3 })).toEqual({ type: "close" });
    expect(releaseTabGesture({ ...base, startedOpen: true, slot: 1 })).toEqual({
      type: "tab",
      index: 1,
    });
  });

  it("opens the menu on a quick upward flick that stayed in the bar", () => {
    expect(releaseTabGesture({ ...base, slot: 2, travelY: -30, velocityY: -800 })).toEqual({
      type: "open",
    });
    expect(releaseTabGesture({ ...base, slot: 2, travelY: -10, velocityY: -800 })).toEqual({
      type: "tab",
      index: 2,
    });
  });
});
