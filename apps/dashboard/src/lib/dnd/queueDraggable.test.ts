// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { queueDraggable } from "./queueDraggable";

const dragData = { id: "second", title: "Queued message" };

const mount = (disabled: boolean) => {
  const node = document.createElement("li");

  return { node, action: queueDraggable(node, { container: dragData.id, dragData, disabled }) };
};

describe("queueDraggable", () => {
  it("leaves vertical panning to the browser while the row is draggable", () => {
    const { node } = mount(false);

    expect(node.style.touchAction).toBe("pan-y");
    expect(node.draggable).toBe(true);
  });

  it("keeps the row itself out of the tab order so only the handle is reachable", () => {
    const { node } = mount(false);

    expect(node.tabIndex).toBe(-1);
  });

  it("re-applies the relaxed touch and focus behaviour after the library updates", () => {
    const { node, action } = mount(false);

    node.style.touchAction = "none";
    node.tabIndex = 0;
    action.update({ container: dragData.id, dragData, disabled: false });

    expect(node.style.touchAction).toBe("pan-y");
    expect(node.tabIndex).toBe(-1);
  });

  it("clears the touch override once the row is disabled", () => {
    const { node } = mount(true);

    expect(node.style.touchAction).toBe("");
  });
});
