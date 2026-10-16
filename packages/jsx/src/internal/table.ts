import type { CompiledNode, CompileElementOptions, ErrorPath } from "#internal/types";
import { Array, Effect, Number, pipe, Schema } from "effect";
import { decodeAttribute } from "#internal/attributes";
import { ensureChildren, makeNode } from "#internal/nodeStructure";
import { inferParagraphs, makeEmptyParagraph } from "#internal/paragraphs";
import { readProperties, structureError } from "#internal/validation";
import { TableCellAlignSchema, TableCellSpanSchema } from "#schema/attrs";

const TABLE_MAX_ROWS = 200;
const TABLE_MAX_COLUMNS = 20;

const nodesOf = (children: ReadonlyArray<CompiledNode>) =>
  pipe(
    children,
    Array.map(({ node }) => node),
  );

const cellSpan = ({ node }: CompiledNode) => {
  const colspan = node.attrs?.colspan;
  return typeof colspan === "number" ? colspan : 1;
};

export const compileTable = Effect.fn("@reintersect/jsx/compileTable")(function* (
  options: CompileElementOptions,
) {
  const { element, path } = options;
  yield* readProperties(element, [], path);
  const rows = yield* ensureChildren({ ...options, allowed: ["tableRow"], requireChildren: true });
  if (rows.length > TABLE_MAX_ROWS) {
    return yield* structureError("table", "limit-exceeded", [...path, "children"]);
  }

  return makeNode("table", "block", path, { content: nodesOf(rows) });
});

export const compileTableRow = Effect.fn("@reintersect/jsx/compileTableRow")(function* (
  options: CompileElementOptions,
) {
  const { element, path } = options;
  yield* readProperties(element, [], path);
  const cells = yield* ensureChildren({
    ...options,
    allowed: ["tableCell"],
    requireChildren: true,
  });
  if (Number.sumAll(pipe(cells, Array.map(cellSpan))) > TABLE_MAX_COLUMNS) {
    return yield* structureError("tableRow", "limit-exceeded", [...path, "children"]);
  }

  return makeNode("tableRow", "tableRow", path, { content: nodesOf(cells) });
});

interface CellParagraphsOptions {
  readonly children: ReadonlyArray<CompiledNode>;
  readonly name: string;
  readonly path: ErrorPath;
  readonly strict: boolean;
}

const cellParagraphs = ({ children, name, path, strict }: CellParagraphsOptions) => {
  const paragraphs = strict ? children : inferParagraphs(children);
  const invalid = pipe(
    paragraphs,
    Array.findFirst((child) => child.name !== "paragraph"),
  );
  if (invalid._tag === "Some") {
    const constraint = invalid.value.category === "inline" ? "blocks-only" : "inline-only";
    return Effect.fail(structureError(name, constraint, invalid.value.path, invalid.value.name));
  }
  if (paragraphs.length > 0) return Effect.succeed(paragraphs);

  return strict
    ? Effect.fail(structureError(name, "requires-child", [...path, "children"]))
    : Effect.succeed([makeEmptyParagraph(path)]);
};

export const compileTableCell = Effect.fn("@reintersect/jsx/compileTableCell")(function* ({
  compileChildren,
  element,
  path,
  state,
}: CompileElementOptions) {
  const properties = yield* readProperties(element, ["align", "colspan", "rowspan"], path);
  const colspan = yield* decodeAttribute({
    attribute: "colspan",
    element: element.name,
    path,
    schema: Schema.UndefinedOr(TableCellSpanSchema),
    value: properties.colspan,
  });
  const rowspan = yield* decodeAttribute({
    attribute: "rowspan",
    element: element.name,
    path,
    schema: Schema.UndefinedOr(TableCellSpanSchema),
    value: properties.rowspan,
  });
  const align = yield* decodeAttribute({
    attribute: "align",
    element: element.name,
    path,
    schema: Schema.UndefinedOr(TableCellAlignSchema),
    value: properties.align,
  });

  const children = yield* compileChildren(element.children, state, [...path, "children"]);
  const paragraphs = yield* cellParagraphs({
    children,
    name: element.name,
    path,
    strict: state.strict,
  });
  return makeNode(element.name, "tableCell", path, {
    attrs: { align: align ?? null, colspan: colspan ?? 1, colwidth: null, rowspan: rowspan ?? 1 },
    content: nodesOf(paragraphs),
  });
});
