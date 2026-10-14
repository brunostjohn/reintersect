// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  acceptDrag,
  acceptsDrag,
  dropEffectFor,
  guardUnclaimedDrop,
  markReorderDrag,
  REORDER_DRAG_TYPE,
  reorderSource,
} from "./dropRule";

const REORDER = [REORDER_DRAG_TYPE, "text/plain"];
const REORDER_FROM_IMAGE = [REORDER_DRAG_TYPE, "text/uri-list", "Files"];
const FILES = ["Files"];
const LINK = ["text/uri-list", "text/plain"];

const dragOver = (types: ReadonlyArray<string>, defaultPrevented = false) => {
  const dataTransfer: Pick<DataTransfer, "types" | "dropEffect"> = { types, dropEffect: "none" };

  return { dataTransfer, defaultPrevented, preventDefault: vi.fn() };
};

const dragStart = () => {
  const dataTransfer: Pick<DataTransfer, "effectAllowed" | "setData"> = {
    effectAllowed: "uninitialized",
    setData: vi.fn(),
  };

  return { dataTransfer };
};

describe("dropEffectFor", () => {
  it("lets a reorder region take only the app's own reorder drags, as a move", () => {
    expect(dropEffectFor({ types: REORDER, zone: "reorder" })).toBe("move");
    expect(dropEffectFor({ types: FILES, zone: "reorder" })).toBeNull();
    expect(dropEffectFor({ types: LINK, zone: "reorder" })).toBeNull();
  });

  it("lets a file drop zone take only external file drags, as a copy", () => {
    expect(dropEffectFor({ types: FILES, zone: "files" })).toBe("copy");
    expect(dropEffectFor({ types: LINK, zone: "files" })).toBeNull();
  });

  it("keeps a file drop zone off a reorder drag, even one that carries a dragged image", () => {
    expect(dropEffectFor({ types: REORDER, zone: "files" })).toBeNull();
    expect(dropEffectFor({ types: REORDER_FROM_IMAGE, zone: "files" })).toBeNull();
  });
});

describe("acceptDrag", () => {
  it("accepts a matching drag with its effect", () => {
    const event = dragOver(FILES);

    expect(acceptDrag(event, "files")).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.dataTransfer.dropEffect).toBe("copy");
  });

  it("leaves a refused drag untouched so the browser shows it cannot drop", () => {
    const event = dragOver(REORDER);

    expect(acceptDrag(event, "files")).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe("none");
  });

  it("refuses a drag without a data transfer", () => {
    const event = { dataTransfer: null, defaultPrevented: false, preventDefault: vi.fn() };

    expect(acceptDrag(event, "reorder")).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});

describe("acceptsDrag", () => {
  it("answers without touching the event", () => {
    expect(acceptsDrag(dragOver(FILES), "files")).toBe(true);
    expect(acceptsDrag(dragOver(REORDER_FROM_IMAGE), "files")).toBe(false);
    expect(acceptsDrag({ dataTransfer: null }, "files")).toBe(false);
  });
});

describe("guardUnclaimedDrop", () => {
  it("refuses an external drag nothing claimed, so it cannot open the file", () => {
    const event = dragOver(FILES);

    guardUnclaimedDrop(event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.dataTransfer.dropEffect).toBe("none");
  });

  it("keeps the effect a drop zone already chose", () => {
    const event = dragOver(FILES, true);

    event.dataTransfer.dropEffect = "copy";
    guardUnclaimedDrop(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe("copy");
  });

  it("never touches the app's own reorder drags", () => {
    const event = dragOver(REORDER);

    guardUnclaimedDrop(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe("none");
  });
});

describe("markReorderDrag", () => {
  it("declares a move and tags the drag as the app's own", () => {
    const event = dragStart();

    markReorderDrag(event);

    expect(event.dataTransfer.effectAllowed).toBe("move");
    expect(event.dataTransfer.setData).toHaveBeenCalledWith(REORDER_DRAG_TYPE, "");
  });
});

describe("reorderSource", () => {
  const dispatchDragStart = (element: HTMLElement) => {
    const { dataTransfer } = dragStart();
    const event = new Event("dragstart", { bubbles: true });

    Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
    element.dispatchEvent(event);

    return dataTransfer;
  };

  it("marks every drag that starts on the element until it is detached", () => {
    const element = document.createElement("li");
    const detach = reorderSource(element);

    expect(dispatchDragStart(element).effectAllowed).toBe("move");

    detach();

    expect(dispatchDragStart(element).effectAllowed).toBe("uninitialized");
  });

  it("marks a drag that starts on a child, such as a row's avatar", () => {
    const element = document.createElement("li");
    const avatar = document.createElement("img");

    element.append(avatar);
    reorderSource(element);

    expect(dispatchDragStart(avatar).setData).toHaveBeenCalledWith(REORDER_DRAG_TYPE, "");
  });
});
