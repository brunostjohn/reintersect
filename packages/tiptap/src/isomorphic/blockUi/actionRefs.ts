import type { BlockUiDocument, BlockUiNode } from "./types.ts";
import { Array, Option, pipe, Schema } from "effect";
import { ActionRefAttrSchema } from "./attrs";

const TableMenuRowsSchema = Schema.Array(
  Schema.Struct({ menu: Schema.optional(Schema.Array(Schema.Struct({ action: Schema.Unknown }))) }),
);

const refOf = (value: unknown) =>
  Option.map(Schema.decodeUnknownOption(ActionRefAttrSchema)(value), ({ ref }) => ref);

const tableMenuRefs = (rows: unknown) =>
  pipe(
    Schema.decodeUnknownOption(TableMenuRowsSchema)(rows),
    Option.map(
      Array.flatMap(({ menu = [] }) => Array.filterMap(menu, ({ action }) => refOf(action))),
    ),
    Option.getOrElse(() => []),
  );

const nodeRefs = (node: BlockUiNode): ReadonlyArray<string> => {
  const attrs = node.attrs ?? {};

  return [
    ...Array.filterMap([attrs.action, attrs.search, attrs.onChange], refOf),
    ...tableMenuRefs(attrs.rows),
    ...Array.flatMap(node.content ?? [], nodeRefs),
  ];
};

export const collectActionRefs = (document: BlockUiDocument) =>
  Array.dedupe(Array.flatMap(document.content, nodeRefs));
