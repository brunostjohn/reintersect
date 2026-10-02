import type { RowKey } from "./types";
import { describe, expect, test } from "vitest";
import { RowSpans } from "./rowSpans";

interface Row {
  id: string;
}

interface FixtureOptions {
  sizes: readonly number[];
  rendered?: readonly number[];
  groupEndKey?: (row: Row) => RowKey | undefined;
}

const ESTIMATE = 50;

const fixture = ({ sizes, rendered = [], groupEndKey }: FixtureOptions) => {
  const rows = sizes.map((_, index) => ({ id: `r${index}` }));
  const starts = sizes.map((_, index) =>
    sizes.slice(0, index).reduce((total, size) => total + size, 0),
  );
  const items = rendered.map((index) => ({
    key: rows[index].id,
    index,
    start: starts[index],
    end: starts[index] + sizes[index],
    size: sizes[index],
    lane: 0,
  }));
  return new RowSpans<Row>({
    virtualizer: { items, startOfIndex: (index) => starts[index] ?? null },
    rows: {
      at: (index) => rows[index],
      indexOfKey: (key) => {
        const index = rows.findIndex((row) => row.id === key);
        return index === -1 ? undefined : index;
      },
      length: rows.length,
    },
    estimateSize: () => ESTIMATE,
    groupEndKey,
  });
};

describe("RowSpans", () => {
  test("sizes a row from its rendered item, then from the next start, then from its estimate", () => {
    const spans = fixture({ sizes: [8, 120, 40], rendered: [1] });

    expect(spans.sizeOfIndex(1)).toBe(120);
    expect(spans.sizeOfIndex(0)).toBe(8);
    expect(spans.sizeOfIndex(2)).toBe(ESTIMATE);
  });

  test("spans the row alone without groupEndKey", () => {
    const spans = fixture({ sizes: [8, 120, 40, 16] });

    expect(spans.spanOf("r1")).toEqual({
      startIndex: 1,
      endIndex: 1,
      start: 8,
      end: 128,
      size: 120,
    });
    expect(spans.spanOf("missing")).toBeUndefined();
  });

  test("spans a group from its head to the row groupEndKey names", () => {
    const spans = fixture({
      sizes: [8, 120, 40, 16, 8, 60],
      rendered: [3],
      groupEndKey: ({ id }) => (id === "r0" ? "r3" : undefined),
    });

    expect(spans.spanOf("r0")).toEqual({
      startIndex: 0,
      endIndex: 3,
      start: 0,
      end: 184,
      size: 184,
    });
    expect(spans.spanOf("r4")).toEqual({
      startIndex: 4,
      endIndex: 4,
      start: 184,
      end: 192,
      size: 8,
    });
  });

  test("extends a group whose end is not loaded to the last loaded row", () => {
    const spans = fixture({
      sizes: [40, 8, 120, 40],
      groupEndKey: ({ id }) => (id === "r1" ? "unloaded" : undefined),
    });

    expect(spans.spanOf("r1")).toEqual({
      startIndex: 1,
      endIndex: 3,
      start: 40,
      end: 168 + ESTIMATE,
      size: 128 + ESTIMATE,
    });
  });

  test("never ends a group before its head", () => {
    const spans = fixture({
      sizes: [40, 8, 120],
      groupEndKey: ({ id }) => (id === "r1" ? "r0" : undefined),
    });

    expect(spans.spanOf("r1")).toEqual({ startIndex: 1, endIndex: 1, start: 40, end: 48, size: 8 });
  });
});
