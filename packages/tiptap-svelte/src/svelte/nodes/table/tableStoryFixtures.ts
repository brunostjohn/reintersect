import type { Editor, JSONContent } from "@tiptap/core";
import { personMentionNode, type TableCellAlign } from "@reintersect/tiptap/isomorphic";
import { TextSelection } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import { Array, Option, Predicate } from "effect";
import { positionedTables } from "./traversal.ts";

type Inline = string | JSONContent;

interface CellAttrs {
  readonly colspan?: number;
  readonly rowspan?: number;
  readonly colwidth?: ReadonlyArray<number>;
  readonly align?: TableCellAlign;
}

interface CellSpec {
  readonly _tag: "Cell";
  readonly content: ReadonlyArray<Inline>;
  readonly attrs?: CellAttrs;
}

type CellInput = Inline | CellSpec;

const isCellSpec = (input: CellInput): input is CellSpec => Predicate.isTagged(input, "Cell");

const inline = (value: Inline): JSONContent =>
  Predicate.isString(value) ? { type: "text", text: value } : value;

const paragraph = (...content: ReadonlyArray<Inline>): JSONContent =>
  Array.match(
    Array.filter(content, (part) => part !== ""),
    {
      onEmpty: () => ({ type: "paragraph" }),
      onNonEmpty: (parts) => ({ type: "paragraph", content: Array.map(parts, inline) }),
    },
  );

const cellOf =
  (type: "tableCell" | "tableHeader") =>
  (input: CellInput): JSONContent => {
    const spec = isCellSpec(input) ? input : cell(input);

    return {
      type,
      ...(spec.attrs ? { attrs: spec.attrs } : {}),
      content: [paragraph(...spec.content)],
    };
  };

const row = (type: "tableCell" | "tableHeader", cells: ReadonlyArray<CellInput>): JSONContent => ({
  type: "tableRow",
  content: Array.map(cells, cellOf(type)),
});

const cell = (...content: ReadonlyArray<Inline>): CellSpec => ({ _tag: "Cell", content });

const span = (content: Inline, attrs: CellAttrs): CellSpec => ({
  _tag: "Cell",
  content: [content],
  attrs,
});

interface TableSpec {
  readonly header?: ReadonlyArray<CellInput>;
  readonly rows: ReadonlyArray<ReadonlyArray<CellInput>>;
}

const table = ({ header, rows }: TableSpec): JSONContent => ({
  type: "table",
  content: [
    ...(header ? [row("tableHeader", header)] : []),
    ...Array.map(rows, (cells) => row("tableCell", cells)),
  ],
});

export const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const link = (text: string, href: string): JSONContent => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href, target: "_blank" } }],
});

const bold = (text: string): JSONContent => ({ type: "text", text, marks: [{ type: "bold" }] });

const code = (text: string): JSONContent => ({ type: "text", text, marks: [{ type: "code" }] });

const right = (content: Inline) => span(content, { align: "right" });

export const PLAIN_TABLE = table({
  header: ["Milestone", "Owner", "Due", "Status"],
  rows: [
    ["Composer beta", "Ada Lovelace", "12 Oct", "Shipped"],
    ["QA sign-off", "Grace Hopper", "19 Oct", "In review"],
    ["General release", "Bruno St John", "26 Oct", ""],
  ],
});

export const NO_HEADER_TABLE = table({
  rows: [
    ["Plan", "Team"],
    ["Seats", "25"],
    ["Price per seat", "$12 a month"],
    ["Billing", "Annual, invoiced in advance"],
  ],
});

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];

const monthly = (base: number) =>
  Array.map(MONTHS, (_, index) => right((base + index * 137).toLocaleString("en-US")));

const widthOf = (colwidth: number) => (content: Inline) => span(content, { colwidth: [colwidth] });

export const WIDE_TABLE = table({
  header: [
    widthOf(168)("Metric"),
    ...Array.map(MONTHS, (month) => span(month, { colwidth: [96], align: "right" })),
  ],
  rows: [
    [widthOf(168)("Signups"), ...monthly(1204)],
    [widthOf(168)("Activated"), ...monthly(812)],
    [widthOf(168)("Retained after 30 days"), ...monthly(604)],
    [widthOf(168)("Churned"), ...monthly(41)],
  ],
});

export const MERGED_TABLE = table({
  header: ["Week", "Monday", "Tuesday", "Wednesday"],
  rows: [
    [span("Week 1", { rowspan: 2 }), span("Design review", { colspan: 2 }), "Retro"],
    ["Pairing", "Pairing", "Demo"],
    ["Week 2", span("Team offsite in Lisbon", { colspan: 3 })],
  ],
});

export const RICH_TABLE = table({
  header: ["Topic", "Owner", "Spec", right("Budget")],
  rows: [
    [
      bold("Pricing page"),
      personMentionNode("member-ada", "Ada Lovelace"),
      link("Pricing spec", "https://example.com/pricing-spec"),
      right("$4,800"),
    ],
    [
      cell("Rename ", code("seatLimit"), " before launch"),
      personMentionNode("member-grace", "Grace Hopper"),
      link("Migration notes", "https://example.com/migration-notes"),
      right("$1,250"),
    ],
  ],
});

const CUSTOMERS = ["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Tyrell"];

export const MANY_ROWS_TABLE = table({
  header: [right("#"), "Customer", right("Seats"), "Renewal"],
  rows: Array.makeBy(40, (index) => [
    right(String(index + 1)),
    `${CUSTOMERS[index % CUSTOMERS.length]} ${Math.floor(index / CUSTOMERS.length) + 1}`,
    right(String(10 + ((index * 7) % 90))),
    `${(index % 28) + 1} Nov`,
  ]),
});

export const EMPTY_TABLE = table({
  header: ["", "", ""],
  rows: [
    ["", "", ""],
    ["", "", ""],
  ],
});

export const LIMIT_TABLE = table({
  header: Array.makeBy(20, (index) => `C${index + 1}`),
  rows: [Array.makeBy(20, () => "0"), Array.makeBy(20, () => "0")],
});

export const INTRO = paragraph("Here is where the reply composer launch stands.");

export const OUTRO = paragraph("Dates move if QA finds blockers.");

const cellPos = (editor: Editor, rowIndex: number, column: number) =>
  Option.flatMap(Array.head(positionedTables(editor.state.doc)), ({ node, pos }) => {
    const map = TableMap.get(node);

    return Option.map(
      Array.get(map.map, rowIndex * map.width + column),
      (offset) => pos + 1 + offset,
    );
  });

export const placeCaret = (rowIndex: number, column: number) => (editor: Editor) =>
  Option.map(cellPos(editor, rowIndex, column), (pos) =>
    editor
      .chain()
      .focus()
      .command(({ tr }) => {
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
        return true;
      })
      .run(),
  );

export const selectCells =
  (anchor: readonly [number, number], head: readonly [number, number]) => (editor: Editor) =>
    Option.map(
      Option.all([cellPos(editor, ...anchor), cellPos(editor, ...head)]),
      ([anchorCell, headCell]) =>
        editor.chain().focus().setCellSelection({ anchorCell, headCell }).run(),
    );

export const hoverTable = (editor: Editor) =>
  requestAnimationFrame(() =>
    editor.view.dom
      .querySelector(".tableWrapper")
      ?.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" })),
  );
