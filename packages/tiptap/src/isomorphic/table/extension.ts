import type { Attributes, JSONContent } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Array, Number, Option, pipe, Schema } from "effect";
import { memoExtension } from "#isomorphic/memoExtension.ts";
import {
  TABLE_CELL_MIN_WIDTH,
  TABLE_COLWIDTH_MAX,
  TABLE_COLWIDTH_MIN,
  TableCellAlignSchema,
} from "./attrs.ts";
import { tableToMarkdown } from "./markdown.ts";
import { tableToPlainText } from "./text.ts";

export interface TableExtensionsOptions {
  readonly resizable?: boolean;
}

const TABLE_CELL_CONTENT = "paragraph+";

const clampColumnWidth = Number.clamp({ minimum: TABLE_COLWIDTH_MIN, maximum: TABLE_COLWIDTH_MAX });

const elementColspan = (element: HTMLElement) =>
  pipe(
    Option.fromNullable(element.getAttribute("colspan")),
    Option.flatMap(Number.parse),
    Option.getOrElse(() => 1),
  );

const normalizedColumnWidths = (element: HTMLElement, parsed: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Array(Schema.Finite))(parsed),
    Option.map((widths) => Array.map(widths, (width) => clampColumnWidth(Math.round(width)))),
    Option.filter((widths) => widths.length === elementColspan(element)),
    Option.getOrNull,
  );

const alignStyle = (align: unknown) =>
  Option.match(Schema.decodeUnknownOption(TableCellAlignSchema)(align), {
    onNone: () => ({}),
    onSome: (value) => ({ style: `text-align: ${value}` }),
  });

const cellAttributes = (parent: Attributes) => ({
  ...parent,
  colwidth: {
    ...parent.colwidth,
    parseHTML: (element: HTMLElement) =>
      normalizedColumnWidths(element, parent.colwidth?.parseHTML?.(element)),
  },
  align: {
    ...parent.align,
    renderHTML: (attributes: Record<string, unknown>) => alignStyle(attributes.align),
  },
});

const tableNode = memoExtension(() =>
  Table.extend({
    renderText: ({ node }) => `${tableToPlainText(node.toJSON())}\n`,
    renderMarkdown: (node: JSONContent, helpers) =>
      tableToMarkdown(node, (paragraph) => helpers.renderChildren(paragraph.content ?? [])),
  }),
);

const configuredTable = (resizable: boolean) =>
  tableNode().configure({
    resizable,
    renderWrapper: true,
    cellMinWidth: TABLE_CELL_MIN_WIDTH,
    allowTableNodeSelection: true,
  });

const canonicalTable = memoExtension(() => configuredTable(false));
const resizableTable = memoExtension(() => configuredTable(true));

const tableHeader = memoExtension(() =>
  TableHeader.extend({
    content: TABLE_CELL_CONTENT,
    addAttributes() {
      return cellAttributes({ ...this.parent?.() });
    },
  }),
);

const tableCell = memoExtension(() =>
  TableCell.extend({
    content: TABLE_CELL_CONTENT,
    addAttributes() {
      return cellAttributes({ ...this.parent?.() });
    },
  }),
);

export const getTableExtensions = ({ resizable = false }: TableExtensionsOptions = {}) => [
  resizable ? resizableTable() : canonicalTable(),
  TableRow,
  tableHeader(),
  tableCell(),
];
