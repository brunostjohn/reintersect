/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Bold,
  Document,
  Heading,
  Paragraph,
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Array, Effect } from "effect";

const DEFAULT_CELL_ATTRS = { align: null, colspan: 1, colwidth: null, rowspan: 1 };

describe("tables", () => {
  it.effect("renders header and body cells with full attributes", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Table>
          <TableRow>
            <TableHeader colspan={2}>Owner</TableHeader>
          </TableRow>
          <TableRow>
            <TableCell align="center">
              <Bold>Ada</Bold>
            </TableCell>
            <TableCell rowspan={2} />
          </TableRow>
        </Table>,
      );

      expect(inspectReintersectDocumentInput(input).content).toEqual([
        {
          content: [
            {
              content: [
                {
                  attrs: { ...DEFAULT_CELL_ATTRS, colspan: 2 },
                  content: [{ content: [{ text: "Owner", type: "text" }], type: "paragraph" }],
                  type: "tableHeader",
                },
              ],
              type: "tableRow",
            },
            {
              content: [
                {
                  attrs: { ...DEFAULT_CELL_ATTRS, align: "center" },
                  content: [
                    {
                      content: [{ marks: [{ type: "bold" }], text: "Ada", type: "text" }],
                      type: "paragraph",
                    },
                  ],
                  type: "tableCell",
                },
                {
                  attrs: { ...DEFAULT_CELL_ATTRS, rowspan: 2 },
                  content: [{ type: "paragraph" }],
                  type: "tableCell",
                },
              ],
              type: "tableRow",
            },
          ],
          type: "table",
        },
      ]);
    }),
  );

  it.effect("requires explicit paragraphs in strict mode", () =>
    Effect.gen(function* () {
      const explicit = yield* renderReintersect(
        <Document>
          <Table>
            <TableRow>
              <TableCell>
                <Paragraph>Ada</Paragraph>
              </TableCell>
            </TableRow>
          </Table>
        </Document>,
        { strict: true },
      );
      const bare = yield* renderReintersect(
        <Document>
          <Table>
            <TableRow>
              <TableCell>Ada</TableCell>
            </TableRow>
          </Table>
        </Document>,
        { strict: true },
      ).pipe(Effect.flip);

      expect(inspectReintersectDocumentInput(explicit).content?.[0]?.type).toBe("table");
      expect(bare).toMatchObject({
        child: "text",
        constraint: "blocks-only",
        parent: "tableCell",
      });
    }),
  );

  it.effect("rejects misplaced table children", () =>
    Effect.gen(function* () {
      const bareRow = yield* renderReintersect(Table({ children: "row" } as never)).pipe(
        Effect.flip,
      );
      const bareCell = yield* renderReintersect(
        <Table>
          <TableRow>
            <Paragraph>cell</Paragraph>
          </TableRow>
        </Table>,
      ).pipe(Effect.flip);
      const headingCell = yield* renderReintersect(
        <Table>
          <TableRow>
            <TableCell>
              <Heading>Title</Heading>
            </TableCell>
          </TableRow>
        </Table>,
      ).pipe(Effect.flip);

      expect(bareRow).toMatchObject({ constraint: "table-rows-only", parent: "table" });
      expect(bareCell).toMatchObject({ constraint: "table-cells-only", parent: "tableRow" });
      expect(headingCell).toMatchObject({
        child: "heading",
        constraint: "inline-only",
        parent: "tableCell",
      });
    }),
  );

  it.effect("enforces row, column, and span limits", () =>
    Effect.gen(function* () {
      const rows = Array.makeBy(201, (index) => (
        <TableRow>
          <TableCell>{index}</TableCell>
        </TableRow>
      ));
      const tooManyRows = yield* renderReintersect(<Table>{rows}</Table>).pipe(Effect.flip);
      const tooWide = yield* renderReintersect(
        <Table>
          <TableRow>
            <TableCell colspan={20} />
            <TableCell />
          </TableRow>
        </Table>,
      ).pipe(Effect.flip);
      const badSpan = yield* renderReintersect(
        <Table>
          <TableRow>
            <TableCell colspan={21} />
          </TableRow>
        </Table>,
      ).pipe(Effect.flip);

      expect(tooManyRows).toMatchObject({ constraint: "limit-exceeded", parent: "table" });
      expect(tooWide).toMatchObject({ constraint: "limit-exceeded", parent: "tableRow" });
      expect(badSpan).toMatchObject({
        _tag: "ReintersectDocumentInvalidAttributesError",
        attribute: "colspan",
        element: "tableCell",
        reason: "out-of-range",
      });
    }),
  );
});
