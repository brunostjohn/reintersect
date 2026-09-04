import { describe, expect, it } from "vitest";
import {
  boundaryDigit,
  changedColumns,
  digitsOf,
  nextOffset,
  REEL_CELL_COUNT,
  REEL_CELLS,
  REEL_SPINS,
  reelColumns,
  settledOffset,
  translatedCells,
} from "./reelNumber";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const FRACTIONAL_OFFSETS = [0, 0.1, 2.5, 4.3, 7, 9, 9.5, 9.99];

describe("digitsOf", () => {
  it("splits a positive integer into its digits", () => {
    expect(digitsOf(0)).toEqual([0]);
    expect(digitsOf(7)).toEqual([7]);
    expect(digitsOf(1204)).toEqual([1, 2, 0, 4]);
  });

  it("clamps fractional, negative, and non-finite values", () => {
    expect(digitsOf(3.7)).toEqual([3]);
    expect(digitsOf(-12)).toEqual([0]);
    expect(digitsOf(Number.NaN)).toEqual([0]);
  });
});

describe("reelColumns", () => {
  it("numbers places from the units digit", () => {
    expect(reelColumns(407)).toEqual([
      { digit: 4, place: 2 },
      { digit: 0, place: 1 },
      { digit: 7, place: 0 },
    ]);
  });

  it("keeps the units place stable when the digit count grows", () => {
    const [units] = reelColumns(9);
    const grown = reelColumns(10);

    expect(units?.place).toBe(0);
    expect(grown.at(-1)).toEqual({ digit: 0, place: 0 });
    expect(grown.at(0)).toEqual({ digit: 1, place: 1 });
  });
});

describe("changedColumns", () => {
  it("stages every column on the first render", () => {
    expect(changedColumns([], [4, 2])).toEqual([0, 1]);
  });

  it("stages only the columns whose digit moved", () => {
    expect(changedColumns([1, 2, 0, 4], [1, 2, 0, 5])).toEqual([3]);
    expect(changedColumns([1, 9], [2, 9])).toEqual([0]);
    expect(changedColumns([7], [7])).toEqual([]);
  });

  it("stages the whole reel across a digit-count rollover", () => {
    expect(changedColumns([9, 9, 9], [1, 0, 0, 0])).toEqual([0, 1, 2, 3]);
    expect(changedColumns([1, 0], [9])).toEqual([0]);
  });
});

describe("REEL_CELLS", () => {
  it("repeats the digits so every landing offset is representable", () => {
    expect(REEL_CELLS).toHaveLength(REEL_CELL_COUNT);
    expect(REEL_CELLS[0]).toBe(0);
    expect(REEL_CELLS[REEL_CELL_COUNT - 1]).toBe((REEL_CELL_COUNT - 1) % 10);
  });
});

describe("settledOffset", () => {
  it("maps an offset onto the equivalent low offset", () => {
    expect(settledOffset(28)).toBe(8);
    expect(settledOffset(9)).toBe(9);
    expect(settledOffset(10)).toBe(0);
  });
});

describe("boundaryDigit", () => {
  it("reads the digit the strip is rolling onto", () => {
    expect(boundaryDigit(7)).toBe(7);
    expect(boundaryDigit(4.3)).toBe(5);
    expect(boundaryDigit(9.5)).toBe(0);
  });
});

describe("nextOffset", () => {
  it("adds a full spin plus the upward digit distance from a settled column", () => {
    expect(nextOffset({ current: 3, prev: 3, next: 5, spins: REEL_SPINS })).toBe(15);
    expect(nextOffset({ current: 3, prev: 3, next: 1, spins: REEL_SPINS })).toBe(21);
    expect(nextOffset({ current: 3, prev: 3, next: 3, spins: REEL_SPINS })).toBe(13);
  });

  it("always rolls upward onto the target digit and stays inside the strip", () => {
    for (const current of FRACTIONAL_OFFSETS) {
      for (const next of DIGITS) {
        const offset = nextOffset({
          current,
          prev: boundaryDigit(current),
          next,
          spins: REEL_SPINS,
        });

        expect(offset % 10).toBe(next);
        expect(offset).toBeGreaterThanOrEqual(current + REEL_SPINS * 10);
        expect(offset).toBeLessThanOrEqual(REEL_CELL_COUNT - 1);
      }
    }
  });

  it("continues from an interrupted position instead of restarting", () => {
    const interrupted = nextOffset({ current: 4.3, prev: boundaryDigit(4.3), next: 7, spins: 1 });

    expect(interrupted).toBe(17);
    expect(settledOffset(interrupted)).toBe(7);
  });
});

describe("translatedCells", () => {
  it("reads the animated cell offset out of a computed matrix", () => {
    expect(translatedCells({ transform: "matrix(1, 0, 0, 1, 0, -260)", cellPx: 20 })).toBe(13);
    expect(translatedCells({ transform: "matrix(1, 0, 0, 1, 0, -86.5)", cellPx: 20 })).toBe(4.325);
  });

  it("gives up on unmeasurable columns", () => {
    expect(translatedCells({ transform: "none", cellPx: 20 })).toBeUndefined();
    expect(
      translatedCells({ transform: "matrix(1, 0, 0, 1, 0, -260)", cellPx: 0 }),
    ).toBeUndefined();
    expect(translatedCells({ transform: "translateY(-260px)", cellPx: 20 })).toBeUndefined();
  });
});
