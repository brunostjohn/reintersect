/// <reference types="jest" />

import { recordRowHeight, rememberedRowHeight } from "./rowHeights";

const BEYOND_LIMIT = 5000;

const rowIn = (scope: string) => ({ scope, width: 390, key: "m1" });

const fill = (scope: string, from: number, count: number) => {
  for (const index of Array.from({ length: count }, (_, offset) => from + offset)) {
    recordRowHeight({ scope, width: 390, key: `r${index}`, size: 40 });
  }
};

describe("remembered row heights", () => {
  it("returns a recorded height for the same scope, row and width bucket", () => {
    const row = rowIn("same-bucket");

    recordRowHeight({ ...row, size: 72 });

    expect(rememberedRowHeight(row)).toBe(72);
    expect(rememberedRowHeight({ ...row, width: row.width + 2 })).toBe(72);
  });

  it("keeps rows of another list, another row or a different width apart", () => {
    const row = rowIn("apart");

    recordRowHeight({ ...row, size: 72 });

    expect(rememberedRowHeight({ ...row, scope: "apart-other" })).toBeUndefined();
    expect(rememberedRowHeight({ ...row, key: "m2" })).toBeUndefined();
    expect(rememberedRowHeight({ ...row, width: 744 })).toBeUndefined();
  });

  it("replaces a height when the row is measured again", () => {
    const row = rowIn("replaced");

    recordRowHeight({ ...row, size: 72 });
    recordRowHeight({ ...row, size: 110 });

    expect(rememberedRowHeight(row)).toBe(110);
  });

  it("ignores empty measurements", () => {
    const row = rowIn("empty");

    recordRowHeight({ ...row, size: 0 });

    expect(rememberedRowHeight(row)).toBeUndefined();
  });

  it("forgets the least recently recorded rows once it holds too many", () => {
    const scope = "bounded";
    const kept = { scope, width: 390, key: "kept" };

    recordRowHeight({ ...kept, size: 11 });
    fill(scope, 0, BEYOND_LIMIT / 2);
    recordRowHeight({ ...kept, size: 12 });
    fill(scope, BEYOND_LIMIT / 2, BEYOND_LIMIT / 2);

    expect(rememberedRowHeight({ scope, width: 390, key: "r0" })).toBeUndefined();
    expect(rememberedRowHeight(kept)).toBe(12);
    expect(rememberedRowHeight({ scope, width: 390, key: `r${BEYOND_LIMIT - 1}` })).toBe(40);
  });
});
