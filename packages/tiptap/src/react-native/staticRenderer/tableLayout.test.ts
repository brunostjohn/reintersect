import type { RenderableJSONContent } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { TABLE_CELL_MIN_WIDTH } from "#isomorphic/table/attrs.ts";
import { tableNode } from "./richContentFixtures";
import { tableLayout } from "./tableLayout";

const cell = (text: string, attrs: Record<string, unknown> = {}): RenderableJSONContent => ({
  type: "tableCell",
  attrs,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const table = (
  ...rows: ReadonlyArray<ReadonlyArray<RenderableJSONContent>>
): RenderableJSONContent => ({
  type: "table",
  content: rows.map((cells) => ({ type: "tableRow", content: [...cells] })),
});

const shape = (layout: ReturnType<typeof tableLayout>) =>
  layout.rows.map((row) => row.segments.map(({ kind, width }) => [kind, width]));

describe("tableLayout", () => {
  it("places merged cells once and keeps every row as wide as the table", () => {
    const layout = tableLayout(tableNode);
    const widths = layout.rows.map((row) =>
      row.segments.reduce((sum, { width }) => sum + width, 0),
    );

    expect(layout.rows.map((row) => row.segments.map(({ kind }) => kind))).toStrictEqual([
      ["cell", "cell", "cell"],
      ["cell", "cell", "cell"],
      ["covered", "cell"],
    ]);
    expect(new Set(widths)).toStrictEqual(new Set([layout.width]));
  });

  it("uses stored column widths and marks headers and alignment", () => {
    const [header] = tableLayout(tableNode).rows;
    const [project, , status] = header?.segments ?? [];

    expect(project?.width).toBe(180);
    expect(project?.kind === "cell" && project.header).toBe(true);
    expect(status?.kind === "cell" && Option.getOrNull(status.align)).toBe("center");
  });

  it("clamps stored widths to the phone range", () => {
    const layout = tableLayout(
      table([cell("a", { colwidth: [1200] }), cell("b", { colwidth: [40] })]),
    );

    expect(shape(layout)).toStrictEqual([
      [
        ["cell", 320],
        ["cell", TABLE_CELL_MIN_WIDTH],
      ],
    ]);
  });

  it("sizes columns without stored widths from their longest single-column cell", () => {
    const layout = tableLayout(
      table([cell("Hi"), cell("word ".repeat(60))], [cell("A longer label"), cell("y")]),
    );

    expect(shape(layout)).toStrictEqual([
      [
        ["cell", 130],
        ["cell", 360],
      ],
      [
        ["cell", 130],
        ["cell", 360],
      ],
    ]);
  });

  it("never narrows a column below its longest word", () => {
    const header: RenderableJSONContent = { ...cell("Reviewer"), type: "tableHeader" };
    const [narrow] = tableLayout(table([header], [cell("Austin")])).rows[0]?.segments ?? [];
    const [wide] = tableLayout(table([cell("Unbreakable".repeat(3))])).rows[0]?.segments ?? [];

    expect(narrow?.width).toBeGreaterThanOrEqual(96);
    expect(wide?.width).toBeGreaterThan(220);
  });

  it("fills ragged rows with empty slots", () => {
    const layout = tableLayout(table([cell("a"), cell("b")], [cell("c")]));

    expect(layout.rows[1]?.segments.map(({ kind }) => kind)).toStrictEqual(["cell", "empty"]);
  });

  it("returns no rows for an empty table", () => {
    expect(tableLayout({ type: "table", content: [] })).toStrictEqual({ width: 0, rows: [] });
  });
});
