// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { containViewportPan } from "./contain-viewport-pan";

interface TouchPoint {
  clientX: number;
  clientY: number;
}

interface TouchDispatchOptions {
  type: string;
  touches: readonly TouchPoint[];
}

const dispatchTouch = (target: EventTarget, { type, touches }: TouchDispatchOptions) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", { value: touches });
  target.dispatchEvent(event);
  return event;
};

interface ScrollerOptions {
  scrollTop: number;
  scrollHeight?: number;
  clientHeight?: number;
}

const mountShell = () => {
  const shell = document.createElement("div");
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  const row = document.createElement("div");
  const composer = document.createElement("div");
  scroller.append(row);
  shell.append(scroller, composer);
  document.body.append(shell);
  const release = containViewportPan(shell);
  const setScroller = ({ scrollTop, scrollHeight = 1000, clientHeight = 300 }: ScrollerOptions) => {
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: clientHeight },
      scrollHeight: { configurable: true, value: scrollHeight },
    });
    scroller.scrollTop = scrollTop;
  };

  return { row, composer, release, setScroller };
};

const swipe = (target: EventTarget, from: number, to: number, x = 10) => {
  dispatchTouch(target, { type: "touchstart", touches: [{ clientX: 10, clientY: from }] });
  return dispatchTouch(target, { type: "touchmove", touches: [{ clientX: x, clientY: to }] });
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("containViewportPan", () => {
  it("blocks a vertical swipe that no scroller can consume", () => {
    const { composer } = mountShell();

    expect(swipe(composer, 100, 160).defaultPrevented).toBe(true);
    expect(swipe(composer, 100, 40).defaultPrevented).toBe(true);
  });

  it("lets an inner scroller consume swipes it has room for", () => {
    const { row, setScroller } = mountShell();
    setScroller({ scrollTop: 200 });

    expect(swipe(row, 100, 160).defaultPrevented).toBe(false);
    expect(swipe(row, 100, 40).defaultPrevented).toBe(false);
  });

  it("blocks the swipe once the inner scroller reaches its edge", () => {
    const { row, setScroller } = mountShell();
    setScroller({ scrollTop: 0 });
    expect(swipe(row, 100, 160).defaultPrevented).toBe(true);
    expect(swipe(row, 100, 40).defaultPrevented).toBe(false);

    setScroller({ scrollTop: 700 });
    expect(swipe(row, 100, 40).defaultPrevented).toBe(true);
    expect(swipe(row, 100, 160).defaultPrevented).toBe(false);
  });

  it("ignores horizontal gestures", () => {
    const { composer } = mountShell();

    expect(swipe(composer, 100, 120, 80).defaultPrevented).toBe(false);
  });

  it("stops listening once released", () => {
    const { composer, release } = mountShell();
    release();

    expect(swipe(composer, 100, 160).defaultPrevented).toBe(false);
  });
});
