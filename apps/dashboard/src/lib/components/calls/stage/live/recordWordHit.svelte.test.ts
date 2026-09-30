import { afterEach, describe, expect, it } from "vitest";
import { nearestRecordWord, recordWordElement } from "./recordWordHit";

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

const LINE_HEIGHT = 18;

const layout = (boxes: readonly Box[]) => {
  const container = document.createElement("div");

  for (const [index, { left, top, width }] of boxes.entries()) {
    const word = document.createElement("span");

    word.setAttribute("data-record-word", String(index));
    word.getBoundingClientRect = () =>
      ({
        left,
        top,
        width,
        height: LINE_HEIGHT,
        right: left + width,
        bottom: top + LINE_HEIGHT,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    container.append(word);
  }

  document.body.append(container);

  return container;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("nearestRecordWord", () => {
  const container = () =>
    layout([
      { left: 0, top: 0, width: 40 },
      { left: 44, top: 0, width: 60 },
      { left: 0, top: 24, width: 50 },
      { left: 54, top: 24, width: 30 },
    ]);

  it("picks the word under the pointer", () => {
    expect(nearestRecordWord(container(), { x: 60, y: 8 })).toBe(1);
  });

  it("picks the closest word on the same line when the pointer is between words", () => {
    expect(nearestRecordWord(container(), { x: 51, y: 30 })).toBe(2);
    expect(nearestRecordWord(container(), { x: 200, y: 30 })).toBe(3);
  });

  it("prefers the line the pointer is on over a word that is only closer sideways", () => {
    expect(nearestRecordWord(container(), { x: 100, y: 28 })).toBe(3);
  });

  it("finds nothing when there are no words", () => {
    expect(nearestRecordWord(layout([]), { x: 0, y: 0 })).toBeNull();
  });
});

describe("recordWordElement", () => {
  it("finds a word by its index", () => {
    const words = layout([
      { left: 0, top: 0, width: 10 },
      { left: 12, top: 0, width: 10 },
    ]);

    expect(recordWordElement(words, 1)?.getAttribute("data-record-word")).toBe("1");
    expect(recordWordElement(words, 5)).toBeNull();
  });
});
