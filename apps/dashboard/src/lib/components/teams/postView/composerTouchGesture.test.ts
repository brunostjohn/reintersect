// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { dismissComposerOnSwipe } from "./composerTouchGesture";

interface TouchPoint {
  clientX: number;
  clientY: number;
}

interface TouchDispatchOptions {
  type: string;
  touches: readonly TouchPoint[];
  timeStamp: number;
}

const dispatchTouch = (target: EventTarget, { type, touches, timeStamp }: TouchDispatchOptions) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    timeStamp: { value: timeStamp },
    touches: { value: touches },
  });
  target.dispatchEvent(event);
  return event;
};

const mountComposer = () => {
  const composer = document.createElement("div");
  const editor = document.createElement("textarea");
  Object.defineProperties(editor, {
    clientHeight: { configurable: true, value: 100 },
    scrollHeight: { configurable: true, value: 1000 },
  });
  composer.append(editor);
  document.body.append(composer);
  const removeListeners = dismissComposerOnSwipe(composer);

  return { composer, editor, removeListeners };
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("dismissComposerOnSwipe", () => {
  it("prevents a downward boundary swipe and blurs the editor", () => {
    const { editor } = mountComposer();
    const blur = vi.spyOn(editor, "blur");
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 130 }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(true);
    expect(blur).toHaveBeenCalledOnce();
    expect(document.activeElement).not.toBe(editor);
  });

  it("prevents an upward boundary swipe without blurring the editor", () => {
    const { editor } = mountComposer();
    const blur = vi.spyOn(editor, "blur");
    editor.scrollTop = 900;
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 70 }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(true);
    expect(blur).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor);
  });

  it.each([
    { direction: "down", scrollTop: 40, y: 130 },
    { direction: "up", scrollTop: 500, y: 70 },
  ])("preserves interior long-draft scrolling while swiping $direction", ({ scrollTop, y }) => {
    const { editor } = mountComposer();
    editor.scrollTop = scrollTop;
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: y }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(editor);
  });

  it("preserves a horizontal start and dismisses when the gesture turns downward", () => {
    const { editor } = mountComposer();
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 60, clientY: 110 }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(editor);

    const downwardMove = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 60, clientY: 170 }],
      timeStamp: 150,
    });

    expect(downwardMove.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(editor);
  });

  it("preserves an active text selection", () => {
    const { composer } = mountComposer();
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    const text = document.createTextNode("draft");
    editor.append(text);
    composer.replaceChildren(editor);
    editor.focus();
    const selection = document.getSelection();
    expect(selection).not.toBeNull();
    const range = document.createRange();
    range.selectNodeContents(text);
    selection?.removeAllRanges();
    selection?.addRange(range);

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 130 }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(editor);
  });

  it("preserves a long press before a vertical swipe is claimed", () => {
    const { editor } = mountComposer();
    const blur = vi.spyOn(editor, "blur");
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 130 }],
      timeStamp: 500,
    });

    expect(move.defaultPrevented).toBe(false);
    expect(blur).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor);
  });

  it("continues a claimed boundary swipe after the long-press threshold", () => {
    const { editor } = mountComposer();
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const firstMove = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 120 }],
      timeStamp: 100,
    });
    expect(firstMove.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(editor);

    const laterMove = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 130 }],
      timeStamp: 500,
    });

    expect(laterMove.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(editor);
  });

  it("preserves multitouch gestures", () => {
    const { editor } = mountComposer();
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [
        { clientX: 10, clientY: 100 },
        { clientX: 30, clientY: 100 },
      ],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 140 }],
      timeStamp: 100,
    });

    expect(move.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(editor);
  });

  it("removes all touch listeners during cleanup", () => {
    const { composer, editor, removeListeners } = mountComposer();
    const blur = vi.spyOn(editor, "blur");
    removeListeners();
    editor.focus();

    dispatchTouch(editor, {
      type: "touchstart",
      touches: [{ clientX: 10, clientY: 100 }],
      timeStamp: 0,
    });
    const move = dispatchTouch(editor, {
      type: "touchmove",
      touches: [{ clientX: 10, clientY: 130 }],
      timeStamp: 100,
    });
    dispatchTouch(editor, { type: "touchend", touches: [], timeStamp: 150 });
    dispatchTouch(editor, { type: "touchcancel", touches: [], timeStamp: 200 });

    expect(move.defaultPrevented).toBe(false);
    expect(blur).not.toHaveBeenCalled();
    expect(composer.contains(editor)).toBe(true);
  });
});
