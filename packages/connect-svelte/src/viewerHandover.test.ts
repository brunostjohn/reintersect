import { describe, expect, it } from "vitest";
import { flowMeasurements, scrollMarginOf } from "./viewerHandover";

const rect = (top: number, height: number) => ({
  top,
  height,
  bottom: top + height,
  left: 0,
  right: 640,
  width: 640,
  x: 0,
  y: top,
  toJSON: () => ({}),
});

const withRect = <T extends Element>(element: T, top: number, height: number) =>
  Object.defineProperty(element, "getBoundingClientRect", { value: () => rect(top, height) });

const row = (key: string, top: number, height: number) => {
  const element = document.createElement("div");

  element.setAttribute("data-vrow-key", key);
  return withRect(element, top, height);
};

describe("scrollMarginOf", () => {
  it("places the list in the scroller's content coordinates", () => {
    const scroller = withRect(document.createElement("div"), 40, 600);
    const list = withRect(document.createElement("div"), 260, 900);

    scroller.scrollTop = 120;

    expect(scrollMarginOf({ list, scroller })).toBe(340);
  });
});

describe("flowMeasurements", () => {
  it("measures each in-flow row's real start and size in scroller coordinates", () => {
    const list = withRect(document.createElement("div"), 100, 400);
    const keys = ["a", "b", "c"];

    list.append(row("a", 164, 120.25), row("b", 284.25, 80.5), row("c", 364.75, 96));

    expect(
      flowMeasurements({ list, margin: 300, indexOfKey: (key) => keys.indexOf(key) }),
    ).toStrictEqual([
      { key: "a", index: 0, start: 364, size: 120.25, end: 484.25, lane: 0 },
      { key: "b", index: 1, start: 484.25, size: 80.5, end: 564.75, lane: 0 },
      { key: "c", index: 2, start: 564.75, size: 96, end: 660.75, lane: 0 },
    ]);
  });

  it("leaves unmeasurable and unknown rows to the estimate", () => {
    const list = withRect(document.createElement("div"), 0, 400);

    list.append(row("hidden", 0, 0), row("gone", 0, 90), row("kept", 0, 90));

    expect(
      flowMeasurements({
        list,
        margin: 0,
        indexOfKey: (key) => (key === "gone" ? -1 : 0),
      }).map(({ key }) => key),
    ).toStrictEqual(["kept"]);
  });
});
