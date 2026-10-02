import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnHover } from "./turnHover.svelte";

const FRAME_MS = 16;

const focusTarget = (visible: boolean) => {
  const button = document.createElement("button");

  vi.spyOn(button, "matches").mockImplementation(
    (selector) => visible && selector === ":focus-visible",
  );

  return button;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TurnHover", () => {
  it("reveals a turn while the pointer is over any of its rows", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");

    expect(hover.revealed("assistant1")).toBe(true);
    expect(hover.revealed("assistant2")).toBe(false);
  });

  it("stays revealed while the pointer crosses from one row of the turn to the next", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");
    hover.leave("assistant1");

    expect(hover.revealed("assistant1")).toBe(true);

    hover.enter("assistant1");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(true);
  });

  it("hides the turn one frame after the pointer leaves it", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");
    hover.leave("assistant1");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(false);
  });

  it("hands the reveal straight to the next turn", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");
    hover.leave("assistant1");
    hover.enter("assistant2");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(false);
    expect(hover.revealed("assistant2")).toBe(true);
  });

  it("keeps a turn revealed while keyboard focus is inside it", () => {
    const hover = new TurnHover();

    hover.focus("assistant1", focusTarget(true));
    hover.enter("assistant2");
    hover.leave("assistant2");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(true);

    hover.blur("assistant1");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(false);
  });

  it("lets a turn fade once the pointer leaves after a mouse click focused its action", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");
    hover.focus("assistant1", focusTarget(false));
    hover.leave("assistant1");
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(false);
  });

  it("ignores focus that lands on something other than an element", () => {
    const hover = new TurnHover();

    hover.focus("assistant1", null);

    expect(hover.revealed("assistant1")).toBe(false);
  });

  it("cancels a pending hide when disposed", () => {
    const hover = new TurnHover();

    hover.enter("assistant1");
    hover.leave("assistant1");
    hover.dispose();
    vi.advanceTimersByTime(FRAME_MS);

    expect(hover.revealed("assistant1")).toBe(true);
  });
});
