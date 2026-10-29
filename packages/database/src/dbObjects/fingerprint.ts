import type { DbObject, DbObjectGroup, DbObjectKind } from "./types.ts";
import { createHash } from "node:crypto";
import { Array, Match, Order } from "effect";

const KIND_RANK: Record<DbObjectKind, number> = {
  function: 0,
  check: 1,
  partialIndex: 2,
  trigger: 3,
  publication: 4,
};

const byKind = Order.mapInput(Order.number, (object: DbObject) => KIND_RANK[object.kind]);

export const normaliseSql = (sql: string) => sql.replace(/\s+/g, " ").trim();

export const objectsOf = (group: DbObjectGroup): ReadonlyArray<DbObject> => [
  ...group.functions.map((object) => ({ kind: "function" as const, ...object })),
  ...group.checks.map((object) => ({ kind: "check" as const, ...object })),
  ...group.partialIndexes.map((object) => ({ kind: "partialIndex" as const, ...object })),
  ...group.triggers.map((object) => ({ kind: "trigger" as const, ...object })),
  ...(group.publications ?? []).map((object) => ({ kind: "publication" as const, ...object })),
];

export const inDependencyOrder = (objects: ReadonlyArray<DbObject>) => Array.sort(objects, byKind);

export const allObjects = (groups: ReadonlyArray<DbObjectGroup>) =>
  inDependencyOrder(groups.flatMap(objectsOf));

type ObjectField = string | boolean | ReadonlyArray<string>;

const canonicalField = (field: ObjectField) =>
  Match.value(field).pipe(
    Match.when(Match.string, normaliseSql),
    Match.when(Match.boolean, (flag) => flag),
    Match.orElse((items) => items.map(normaliseSql)),
  );

const canonical = (object: DbObject) =>
  Object.fromEntries(
    Array.sort(
      Object.entries(object).filter(([, field]) => field !== undefined),
      Order.mapInput(Order.string, ([key]: [string, ObjectField]) => key),
    ).map(([key, field]) => [key, canonicalField(field)]),
  );

export const fingerprintObject = (object: DbObject) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(object)))
    .digest("hex");
