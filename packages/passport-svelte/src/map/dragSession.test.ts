import { describe, expect, it } from "vitest";
import { DragSession } from "./dragSession";

const at = (id: number, x: number, y: number) => ({ id, x, y });

describe("DragSession", () => {
  it("holds the pan until the pointer passes 4 px", () => {
    const session = new DragSession();

    session.down(at(1, 100, 100));

    expect(session.move(at(1, 103, 100))).toEqual({ kind: "none" });
    expect(session.move(at(1, 102, 102))).toEqual({ kind: "none" });

    const pan = session.move(at(1, 104.5, 100));

    expect(pan.kind).toBe("pan");
    expect(pan).toMatchObject({ dx: 2.5, dy: -2 });
    expect(session.up(at(1, 104.5, 100))).toEqual({ tap: false, x: 104.5, y: 100 });
  });

  it("taps when the pointer stays within 4 px", () => {
    const session = new DragSession();

    session.down(at(1, 0, 0));
    session.move(at(1, 4, 0));

    expect(session.up(at(1, 4, 0))).toEqual({ tap: true, x: 4, y: 0 });
  });

  it("pans by the delta between moves once dragging", () => {
    const session = new DragSession();

    session.down(at(1, 0, 0));

    expect(session.move(at(1, 5, 0))).toEqual({ kind: "pan", dx: 5, dy: 0 });
    expect(session.move(at(1, 8, 3))).toEqual({ kind: "pan", dx: 3, dy: 3 });
    expect(session.move(at(1, 2, 3))).toEqual({ kind: "pan", dx: -6, dy: 0 });
  });

  it("ignores pointers it never saw", () => {
    const session = new DragSession();

    expect(session.move(at(9, 50, 50))).toEqual({ kind: "none" });
    expect(session.up(at(9, 50, 50))).toEqual({ tap: false, x: 50, y: 50 });
  });

  it("pinches about the midpoint with the spread ratio", () => {
    const session = new DragSession();

    session.down(at(1, 100, 100));
    session.down(at(2, 200, 100));

    expect(session.move(at(2, 300, 100))).toEqual({
      kind: "pinch",
      mx: 200,
      my: 100,
      ratio: 2,
      dmx: 50,
      dmy: 0,
    });

    const lifted = session.move(at(1, 100, 140));

    expect(lifted).toMatchObject({ kind: "pinch", mx: 200, my: 120, dmx: 0, dmy: 20 });
    expect(lifted).toHaveProperty("ratio", Math.hypot(200, 40) / 200);
  });

  it("keeps the ratio at 1 when the pinch starts with no spread", () => {
    const session = new DragSession();

    session.down(at(1, 50, 50));
    session.down(at(2, 50, 50));

    expect(session.move(at(2, 60, 50))).toMatchObject({ kind: "pinch", ratio: 1, dmx: 5 });
  });

  it("never taps or drags after a pinch", () => {
    const session = new DragSession();

    session.down(at(1, 0, 0));
    session.down(at(2, 100, 0));

    expect(session.up(at(2, 100, 0))).toEqual({ tap: false, x: 100, y: 0 });
    expect(session.move(at(1, 40, 0))).toEqual({ kind: "none" });
    expect(session.up(at(1, 40, 0))).toEqual({ tap: false, x: 40, y: 0 });
  });

  it("restarts the pinch from the two pointers left after a third lifts", () => {
    const session = new DragSession();

    session.down(at(1, 0, 0));
    session.down(at(2, 100, 0));
    session.down(at(3, 500, 500));

    expect(session.move(at(3, 500, 500))).toEqual({ kind: "none" });

    session.up(at(1, 0, 0));

    expect(session.move(at(2, 100, 0))).toEqual({
      kind: "pinch",
      mx: 300,
      my: 250,
      ratio: 1,
      dmx: 0,
      dmy: 0,
    });
  });

  it("does not tap after a cancel", () => {
    const session = new DragSession();

    session.down(at(1, 10, 10));
    session.cancel(1);

    expect(session.up(at(1, 10, 10))).toEqual({ tap: false, x: 10, y: 10 });
  });
});
