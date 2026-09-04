import type { TerminalHoverBuffer } from "./terminalHoverLine";
import { describe, expect, it } from "vitest";
import {
  hoverBandGeometry,
  MAX_WRAPPED_ROWS,
  resolveLogicalLineSpan,
  visualRowAt,
} from "./terminalHoverLine";

interface FakeBufferOptions {
  readonly wrapped: ReadonlyArray<boolean>;
  readonly baseY?: number;
  readonly cursorY?: number;
}

const createBuffer = ({ wrapped, baseY = 0, cursorY = wrapped.length - 1 }: FakeBufferOptions) => {
  const reads: number[] = [];

  const buffer: TerminalHoverBuffer = {
    baseY,
    cursorY,
    length: wrapped.length,
    getLine: (index) => {
      reads.push(index);
      const isWrapped = wrapped[index];

      return isWrapped === undefined ? undefined : { isWrapped };
    },
  };

  return { buffer, reads };
};

describe("resolveLogicalLineSpan", () => {
  it("spans a single unwrapped line", () => {
    const { buffer } = createBuffer({ wrapped: [false, false, false, false] });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 4, visualRow: 2 })).toEqual({
      start: 2,
      end: 2,
    });
  });

  it("spans a wrapped run from its first row", () => {
    const { buffer } = createBuffer({ wrapped: [false, false, true, true, false] });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 5, visualRow: 1 })).toEqual({
      start: 1,
      end: 3,
    });
  });

  it("spans a wrapped run from a middle row", () => {
    const { buffer } = createBuffer({ wrapped: [false, false, true, true, false] });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 5, visualRow: 2 })).toEqual({
      start: 1,
      end: 3,
    });
  });

  it("clamps a run starting above the viewport to the first row", () => {
    const { buffer } = createBuffer({
      wrapped: [false, false, false, false, true, true, true, false, false, false],
    });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 5, rows: 3, visualRow: 0 })).toEqual({
      start: 0,
      end: 1,
    });
  });

  it("clamps a run ending below the viewport to the last row", () => {
    const { buffer } = createBuffer({
      wrapped: [false, true, true, true, false, false],
    });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 3, visualRow: 1 })).toEqual({
      start: 0,
      end: 2,
    });
  });

  it("returns undefined below the cursor row", () => {
    const { buffer } = createBuffer({
      wrapped: [false, false, false, false, false, false, false, false],
      cursorY: 2,
    });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 8, visualRow: 5 })).toBeUndefined();
  });

  it("returns undefined outside the viewport rows", () => {
    const { buffer } = createBuffer({ wrapped: [false, false, false, false] });

    expect(
      resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 4, visualRow: -1 }),
    ).toBeUndefined();
    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 4, visualRow: 4 })).toBeUndefined();
  });

  it("bounds both walks over a fully wrapped scrollback", () => {
    const { buffer, reads } = createBuffer({ wrapped: Array.from({ length: 5000 }, () => true) });

    expect(resolveLogicalLineSpan({ buffer, viewportY: 0, rows: 5000, visualRow: 2000 })).toEqual({
      start: 2000 - MAX_WRAPPED_ROWS,
      end: 2000 + MAX_WRAPPED_ROWS,
    });
    expect(reads).toHaveLength(MAX_WRAPPED_ROWS * 2);
  });
});

describe("hoverBandGeometry", () => {
  it("offsets the band by the rows origin and the span height", () => {
    expect(
      hoverBandGeometry({
        rowHeight: 18,
        rowsTop: 140,
        wrapperTop: 100,
        span: { start: 2, end: 4 },
      }),
    ).toEqual({ top: 40 + 36, height: 54 });
  });

  it("returns undefined for a zero or non-finite row height", () => {
    const span = { start: 0, end: 0 };

    expect(hoverBandGeometry({ rowHeight: 0, rowsTop: 10, wrapperTop: 0, span })).toBeUndefined();
    expect(
      hoverBandGeometry({ rowHeight: Number.NaN, rowsTop: 10, wrapperTop: 0, span }),
    ).toBeUndefined();
  });
});

describe("visualRowAt", () => {
  it("maps a pointer position to its row", () => {
    expect(visualRowAt({ pointerY: 140, rowsTop: 100, rowHeight: 18, rows: 10 })).toBe(2);
    expect(visualRowAt({ pointerY: 100, rowsTop: 100, rowHeight: 18, rows: 10 })).toBe(0);
  });

  it("returns undefined outside the row range", () => {
    expect(visualRowAt({ pointerY: 90, rowsTop: 100, rowHeight: 18, rows: 10 })).toBeUndefined();
    expect(visualRowAt({ pointerY: 460, rowsTop: 100, rowHeight: 18, rows: 10 })).toBeUndefined();
  });

  it("returns undefined for a zero or non-finite row height", () => {
    expect(visualRowAt({ pointerY: 140, rowsTop: 100, rowHeight: 0, rows: 10 })).toBeUndefined();
    expect(
      visualRowAt({ pointerY: 140, rowsTop: 100, rowHeight: Number.NaN, rows: 10 }),
    ).toBeUndefined();
  });
});
