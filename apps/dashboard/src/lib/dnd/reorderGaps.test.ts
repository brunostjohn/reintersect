// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { REORDER_DRAG_TYPE } from "./dropRule";
import { reorderGaps } from "./reorderGaps";

const ROW_BOUNDS = [
  { top: 0, bottom: 28 },
  { top: 32, bottom: 60 },
  { top: 64, bottom: 92 },
];
const GAP_Y = 30;
const BELOW_ROWS_Y = 120;
const REORDER = [REORDER_DRAG_TYPE, "text/plain"];

interface DragOptions {
  readonly type: "dragenter" | "dragover" | "drop";
  readonly clientY: number;
  readonly types?: ReadonlyArray<string>;
}

const dispatchDrag = (target: Element, { type, clientY, types = REORDER }: DragOptions) => {
  const dataTransfer: Pick<DataTransfer, "types" | "dropEffect"> = { types, dropEffect: "none" };
  const event = new Event(type, { bubbles: true, cancelable: true });

  Object.defineProperties(event, {
    clientY: { value: clientY },
    dataTransfer: { value: dataTransfer },
  });
  target.dispatchEvent(event);

  return { prevented: event.defaultPrevented, dropEffect: dataTransfer.dropEffect };
};

const mountList = (active = true) => {
  const list = document.createElement("ul");
  const row = document.createElement("li");
  const ondrop = vi.fn();

  list.append(row);
  reorderGaps({ active: () => active, bounds: () => ROW_BOUNDS, ondrop })(list);

  return { list, row, ondrop };
};

describe("reorderGaps", () => {
  it("takes the app's reorder drag in a gap between the rows, as a move", () => {
    const { list } = mountList();

    expect(dispatchDrag(list, { type: "dragenter", clientY: GAP_Y })).toEqual({
      prevented: true,
      dropEffect: "move",
    });
    expect(dispatchDrag(list, { type: "dragover", clientY: GAP_Y })).toEqual({
      prevented: true,
      dropEffect: "move",
    });
  });

  it("commits the drop once when it lands in a gap", () => {
    const { list, ondrop } = mountList();

    expect(dispatchDrag(list, { type: "drop", clientY: GAP_Y }).prevented).toBe(true);
    expect(ondrop).toHaveBeenCalledOnce();
  });

  it("stays out of the way while no drag of its own runs", () => {
    const { list, ondrop } = mountList(false);

    expect(dispatchDrag(list, { type: "dragover", clientY: GAP_Y }).prevented).toBe(false);
    expect(dispatchDrag(list, { type: "drop", clientY: GAP_Y }).prevented).toBe(false);
    expect(ondrop).not.toHaveBeenCalled();
  });

  it("refuses files and links", () => {
    const { list, ondrop } = mountList();

    expect(dispatchDrag(list, { type: "dragover", clientY: GAP_Y, types: ["Files"] })).toEqual({
      prevented: false,
      dropEffect: "none",
    });
    dispatchDrag(list, { type: "drop", clientY: GAP_Y, types: ["text/uri-list"] });

    expect(ondrop).not.toHaveBeenCalled();
  });

  it("refuses the list below the last row, where other rows share the list", () => {
    const { list, ondrop } = mountList();

    expect(dispatchDrag(list, { type: "dragover", clientY: BELOW_ROWS_Y }).prevented).toBe(false);
    dispatchDrag(list, { type: "drop", clientY: BELOW_ROWS_Y });

    expect(ondrop).not.toHaveBeenCalled();
  });

  it("leaves drags over a row to the row's own target", () => {
    const { row, ondrop } = mountList();

    expect(dispatchDrag(row, { type: "dragover", clientY: 10 }).prevented).toBe(false);
    dispatchDrag(row, { type: "drop", clientY: 10 });

    expect(ondrop).not.toHaveBeenCalled();
  });
});
