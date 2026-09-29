import { expect, test, vi } from "vitest";
import { observeTargetInput } from "./targetInput";

test.each(["button", "editor", "released", "cancelled", "detached"])(
  "%s selection does not release following",
  (origin) => {
    const element = document.createElement("div");
    const text = document.createElement(origin === "button" ? "button" : "span");
    if (origin === "editor") text.setAttribute("contenteditable", "true");
    text.textContent = "selected text";
    element.append(text);
    document.body.append(element);
    const onInteraction = vi.fn();
    const detach = observeTargetInput({ element, onInteraction });
    text.dispatchEvent(new MouseEvent("pointerdown", { buttons: 1, bubbles: true }));
    if (origin === "released") document.dispatchEvent(new Event("pointerup"));
    if (origin === "cancelled") document.dispatchEvent(new Event("pointercancel"));
    if (origin === "detached") detach?.();

    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(text);
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));

    expect(onInteraction).not.toHaveBeenCalled();
    detach?.();
    selection?.removeAllRanges();
    element.remove();
  },
);
