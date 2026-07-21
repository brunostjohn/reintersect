import { afterEach, describe, expect, it } from "vitest";
import { createContextMenuInvocation } from "./contextMenuInvocation";

const selectText = (text: Text, start: number, end: number) => {
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);

  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  return range;
};

const dispatchContextMenu = (trigger: HTMLElement, target: HTMLElement) => {
  const captured: { invocation: ReturnType<typeof createContextMenuInvocation> } = {
    invocation: null,
  };

  trigger.addEventListener("contextmenu", (event) => {
    captured.invocation = createContextMenuInvocation(event);
  });
  target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 10, clientY: 20 }));

  return captured.invocation;
};

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

describe("createContextMenuInvocation", () => {
  it("captures the target, trigger, and an in-boundary selection", () => {
    const trigger = document.createElement("article");
    const target = document.createElement("span");
    const text = document.createTextNode("selected text");
    target.append(text);
    trigger.append(target);
    document.body.append(trigger);

    const range = selectText(text, 0, 8);
    const invocation = dispatchContextMenu(trigger, target);

    expect(invocation).not.toBeNull();
    expect(invocation?.target).toBe(target);
    expect(invocation?.trigger).toBe(trigger);
    expect(invocation?.selection?.text).toBe("selected");
    expect(invocation?.selection?.ranges[0]).not.toBe(range);
    expect(invocation?.selection?.ranges[0]?.toString()).toBe("selected");
  });

  it("retains a selection when the pointer is within its client rectangle", () => {
    const trigger = document.createElement("article");
    const target = document.createElement("span");
    const text = document.createTextNode("selected text");
    target.append(text);
    trigger.append(target);
    document.body.append(trigger);

    const range = selectText(text, 0, 8);
    Object.defineProperty(range, "getClientRects", {
      value: () => [
        {
          bottom: 30,
          height: 20,
          left: 0,
          right: 20,
          top: 10,
          width: 20,
          x: 0,
          y: 10,
          toJSON: () => ({}),
        } satisfies DOMRect,
      ],
    });
    Object.defineProperty(range, "cloneRange", { value: () => range });

    const invocation = dispatchContextMenu(trigger, target);

    expect(invocation?.selection?.text).toBe("selected");
  });

  it("rejects selections from outside the trigger boundary", () => {
    const trigger = document.createElement("article");
    const target = document.createElement("span");
    target.textContent = "menu target";
    trigger.append(target);

    const outside = document.createElement("p");
    const outsideText = document.createTextNode("outside selection");
    outside.append(outsideText);
    document.body.append(trigger, outside);

    selectText(outsideText, 0, 7);
    const invocation = dispatchContextMenu(trigger, target);

    expect(invocation?.selection).toBeNull();
  });

  it("rejects a selection when the pointer is outside its client rectangles", () => {
    const trigger = document.createElement("article");
    const target = document.createElement("span");
    const text = document.createTextNode("selected text");
    target.append(text);
    trigger.append(target);
    document.body.append(trigger);

    const range = selectText(text, 0, 8);
    Object.defineProperty(range, "getClientRects", {
      value: () => [
        {
          bottom: 120,
          height: 20,
          left: 100,
          right: 150,
          top: 100,
          width: 50,
          x: 100,
          y: 100,
          toJSON: () => ({}),
        } satisfies DOMRect,
      ],
    });
    Object.defineProperty(range, "cloneRange", { value: () => range });

    const invocation = dispatchContextMenu(trigger, target);

    expect(invocation?.selection).toBeNull();
  });
});
