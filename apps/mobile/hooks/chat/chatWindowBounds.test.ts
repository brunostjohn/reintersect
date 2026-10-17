/// <reference types="jest" />

import { Option } from "effect";
import { isLivePage, keptPages, visiblePages } from "./chatWindowBounds";

const pages = [
  new Set(["a", "b"]),
  new Set(["b", "c", "d"]),
  new Set(["e", "f"]),
  new Set(["g", "h"]),
  new Set(["i"]),
];

describe("visiblePages", () => {
  it("spans from the first page holding the first key to the last holding the last key", () => {
    expect(visiblePages(pages, { firstKey: "b", lastKey: "f" })).toEqual(
      Option.some({ first: 0, last: 2 }),
    );
  });

  it("ignores a range whose keys left the window", () => {
    expect(visiblePages(pages, { firstKey: "z", lastKey: "f" })).toEqual(Option.none());
    expect(visiblePages(pages, { firstKey: "h", lastKey: "a" })).toEqual(Option.none());
  });
});

describe("page margins", () => {
  it("keeps one page live on each side of the visible pages", () => {
    const visible = { first: 2, last: 2 };

    expect([0, 1, 2, 3, 4].map((index) => isLivePage(visible, index))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });

  it("keeps two pages on each side and trims the rest", () => {
    expect(keptPages({ first: 4, last: 5 }, 10)).toEqual({ start: 2, end: 8 });
    expect(keptPages({ first: 0, last: 0 }, 2)).toEqual({ start: 0, end: 2 });
  });
});
