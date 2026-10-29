import type { TableSchema } from "@rocicorp/zero";
import type { DbObjectGroup } from "./types.ts";
import { schema } from "@reintersect/database/generatedZero";
import { Array, Order, pipe } from "effect";

export const ZERO_PUBLICATION_NAME = "reintersect_zero";

export const ZERO_PUBLICATION_TABLES = pipe(
  Object.values<TableSchema>(schema.tables),
  Array.map((table) => table.serverName ?? table.name),
  Array.sort(Order.string),
);

export const ZERO_PUBLICATION: DbObjectGroup = {
  id: "zero_publication",
  functions: [],
  triggers: [],
  checks: [],
  partialIndexes: [],
  publications: [{ name: ZERO_PUBLICATION_NAME, tables: ZERO_PUBLICATION_TABLES }],
};
