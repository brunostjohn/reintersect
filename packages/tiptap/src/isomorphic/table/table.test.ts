import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { paragraphNode, textNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import {
  TABLE_MAX_COLUMNS,
  TABLE_MAX_ROWS,
  tableColumnCount,
  tableLimitIssues,
  tableRows,
  tableShapeIssues,
  tableToMarkdown,
  tableToPlainText,
} from "./index.ts";

type CellType = "tableHeader" | "tableCell";

const cellOf =
  (type: CellType) =>
  (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
    content: [text === "" ? paragraphNode() : textParagraphNode(text)],
  });

const th = cellOf("tableHeader");
const td = cellOf("tableCell");
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const table = (...rows: JSONContent[]): JSONContent => ({ type: "table", content: rows });

const mergedTable = table(
  row(th("Metric"), th("First half", { colspan: 2 })),
  row(td("Revenue", { rowspan: 2 }), td("10"), td("20")),
  row(td("30"), td("40")),
);

describe("table grid", () => {
  it("places merged cells at their top-left slot and leaves covered slots empty", () => {
    expect(tableRows(mergedTable)).toEqual([
      ["Metric", "First half", ""],
      ["Revenue", "10", "20"],
      ["", "30", "40"],
    ]);
    expect(tableColumnCount(mergedTable)).toBe(3);
  });

  it("reads inline chips, emoji and hard breaks as cell text", () => {
    const rich: JSONContent = {
      type: "tableCell",
      content: [
        paragraphNode([
          { type: "mention", attrs: { itemType: "person", id: "member-1", text: "Fabia" } },
          { type: "hardBreak" },
          textNode("ships "),
          { type: "emoji", attrs: { name: "rocket" } },
          textNode(" "),
          { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
        ]),
        textParagraphNode("later"),
      ],
    };

    expect(tableRows(table(row(rich)))).toEqual([["@Fabia ships 🚀 :party: later"]]);
  });
});

describe("tableToPlainText", () => {
  it("writes one line per row with cells joined by pipes", () => {
    expect(tableToPlainText(mergedTable)).toBe("Metric | First half\nRevenue | 10 | 20\n30 | 40");
  });
});

describe("tableToMarkdown", () => {
  it("renders GFM with the first row as the header and covered slots as empty cells", () => {
    expect(tableToMarkdown(mergedTable)).toBe(
      [
        "| Metric | First half |  |",
        "| --- | --- | --- |",
        "| Revenue | 10 | 20 |",
        "|  | 30 | 40 |",
      ].join("\n"),
    );
  });

  it("uses the first row as the header even when it holds body cells", () => {
    expect(tableToMarkdown(table(row(td("a"), td("b")), row(td("1"), td("2"))))).toBe(
      "| a | b |\n| --- | --- |\n| 1 | 2 |",
    );
  });

  it("escapes pipes and joins paragraphs and hard breaks with br tags", () => {
    const cell: JSONContent = {
      type: "tableCell",
      content: [
        paragraphNode([textNode("a | b"), { type: "hardBreak" }, textNode("c")]),
        textParagraphNode("d"),
        paragraphNode(),
      ],
    };

    expect(tableToMarkdown(table(row(th("Notes")), row(cell)))).toBe(
      "| Notes |\n| --- |\n| a \\| b<br>c<br>d |",
    );
  });

  it("marks column alignment from the header row", () => {
    const aligned = table(
      row(
        th("Left", { align: "left" }),
        th("Centre", { align: "center" }),
        th("Right", { align: "right" }),
      ),
      row(td("1"), td("2"), td("3")),
    );

    expect(tableToMarkdown(aligned).split("\n")[1]).toBe("| :--- | :---: | ---: |");
  });

  it("renders cells through a caller's inline renderer", () => {
    const rendered = tableToMarkdown(table(row(th("x"))), () => "**bold**");

    expect(rendered.split("\n")[0]).toBe("| **bold** |");
  });

  it("returns an empty string for a table without rows", () => {
    expect(tableToMarkdown(table())).toBe("");
  });
});

describe("table limits", () => {
  const wide = (count: number) =>
    table(row(...Array.from({ length: count }, (_, index) => td(`c${index}`))));

  it("accepts a table at the limits", () => {
    const tall = table(...Array.from({ length: TABLE_MAX_ROWS }, () => row(td("x"))));

    expect(tableLimitIssues(wide(TABLE_MAX_COLUMNS))).toEqual([]);
    expect(tableLimitIssues(tall)).toEqual([]);
  });

  it("rejects too many columns, counting spans", () => {
    const spanned = table(row(td("a", { colspan: 20 }), td("b")));

    expect(tableShapeIssues(wide(TABLE_MAX_COLUMNS + 1))).toEqual([
      "Tables can have at most 20 columns",
    ]);
    expect(tableShapeIssues(spanned)).toEqual(["Tables can have at most 20 columns"]);
  });

  it("rejects over-wide spans without placing every cell", () => {
    const hostile = table(
      ...Array.from({ length: TABLE_MAX_ROWS }, () =>
        row(...Array.from({ length: 20 }, () => td("x", { colspan: 20, rowspan: 20 }))),
      ),
    );
    const started = performance.now();

    expect(tableShapeIssues(hostile)).toEqual(["Tables can have at most 20 columns"]);
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("rejects too many rows", () => {
    const tall = table(...Array.from({ length: TABLE_MAX_ROWS + 1 }, () => row(td("x"))));

    expect(tableShapeIssues(tall)).toEqual(["Tables can have at most 200 rows"]);
  });

  it("reports span, width and alignment issues once per document", () => {
    const document: JSONContent = {
      type: "doc",
      content: [
        textParagraphNode("Intro"),
        table(
          row(
            td("a", { colspan: 0 }),
            td("b", { rowspan: 21 }),
            td("c", { colwidth: [39] }),
            td("d", { colwidth: [100], colspan: 2 }),
          ),
          row(
            td("e", { colwidth: ["120px; position: fixed"] }),
            td("f", { align: "justify; color: red" }),
          ),
        ),
      ],
    };

    expect(tableLimitIssues(document)).toEqual([
      "Table cells can span 1 to 20 rows or columns",
      "Table column widths must be whole pixels from 40 to 1200, one per column",
      "Table cell alignment must be left, center or right",
    ]);
  });

  it("finds tables nested in other blocks", () => {
    const document: JSONContent = {
      type: "doc",
      content: [{ type: "blockquote", content: [wide(TABLE_MAX_COLUMNS + 1)] }],
    };

    expect(tableLimitIssues(document)).toEqual(["Tables can have at most 20 columns"]);
  });

  it("checks the shape of a table nested inside a cell", () => {
    const nested = table(row({ ...th("Outer"), content: [wide(TABLE_MAX_COLUMNS + 1)] }));

    expect(tableLimitIssues(nested)).toEqual(["Tables can have at most 20 columns"]);
  });

  it("checks cells in nested tables, outside any table and without object attributes", () => {
    const document: JSONContent = {
      type: "doc",
      content: [
        table(row({ ...th("Outer"), content: [table(row(td("Inner", { colspan: 5000 })))] })),
        td("Loose", { colwidth: "100px;background:url(x)" }),
        { ...td("Shapeless"), attrs: [] },
      ],
    };

    expect(tableLimitIssues(document)).toEqual([
      "Table cells can span 1 to 20 rows or columns",
      "Table column widths must be whole pixels from 40 to 1200, one per column",
      "Table cell attributes are invalid",
    ]);
  });
});
