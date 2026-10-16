import type { ReintersectAppJsonSchemaBudget, ReintersectAppJsonSchemaComplexity } from "./types";
import { Array, Either, Option, Predicate, Record } from "effect";
import { jsonSchemaReferenceTarget } from "./jsonSchemaPointer";

const MAX_NESTING = 128;

const DATA_KEYWORDS: ReadonlyArray<string> = ["const", "default", "enum", "examples"];

const SCHEMA_MAP_KEYWORDS: ReadonlyArray<string> = [
  "$defs",
  "definitions",
  "properties",
  "patternProperties",
  "dependentSchemas",
];

const DYNAMIC_REFERENCE_KEYWORDS: ReadonlyArray<string> = ["$dynamicRef", "$recursiveRef"];

const RESOURCE_KEYWORDS: ReadonlyArray<string> = ["$id", "id"];

type Measured = Either.Either<ReintersectAppJsonSchemaBudget, ReintersectAppJsonSchemaComplexity>;

type Position = "schema" | "map" | "data";

interface Walk {
  readonly root: unknown;
  readonly expanding: ReadonlyArray<unknown>;
  readonly position: Position;
  readonly nesting: number;
}

export const spendJsonSchemaBudget = (
  budget: ReintersectAppJsonSchemaBudget,
  cost: ReintersectAppJsonSchemaBudget,
): Measured =>
  budget.nodes >= cost.nodes && budget.bytes >= cost.bytes
    ? Either.right({ nodes: budget.nodes - cost.nodes, bytes: budget.bytes - cost.bytes })
    : Either.left("oversized");

const measureEach = (
  children: ReadonlyArray<readonly [unknown, Walk]>,
  budget: ReintersectAppJsonSchemaBudget,
) => {
  const start: Measured = Either.right(budget);

  return Array.reduce(children, start, (measured, [value, walk]) =>
    Either.flatMap(measured, (remaining) => measureValue(value, remaining, walk)),
  );
};

const measureReference = (
  reference: string,
  budget: ReintersectAppJsonSchemaBudget,
  walk: Walk,
): Measured =>
  Either.flatMap(jsonSchemaReferenceTarget(walk.root, reference), (target) =>
    Option.match(target, {
      onNone: (): Measured => Either.right(budget),
      onSome: (resolved) => {
        if (walk.expanding.includes(resolved)) return Either.left("cyclic");

        return Either.flatMap(spendJsonSchemaBudget(budget, { nodes: 1, bytes: 0 }), (remaining) =>
          measureValue(resolved, remaining, {
            root: walk.root,
            expanding: [...walk.expanding, resolved],
            position: "schema",
            nesting: walk.nesting + 1,
          }),
        );
      },
    }),
  );

const keywordPosition = (keyword: string, value: unknown): Position => {
  if (Array.contains(DATA_KEYWORDS, keyword)) return "data";

  return Array.contains(SCHEMA_MAP_KEYWORDS, keyword) && Predicate.isRecord(value)
    ? "map"
    : "schema";
};

const measureObject = (
  record: Readonly<Record<string, unknown>>,
  budget: ReintersectAppJsonSchemaBudget,
  walk: Walk,
): Measured => {
  const entries = Record.toEntries(record);
  const inner = { ...walk, nesting: walk.nesting + 1 };
  const cost = {
    nodes: entries.length,
    bytes: Array.reduce(entries, 2, (total, [key]) => total + key.length + 4),
  };
  const hasString = (keyword: string) => Predicate.isString(record[keyword]);

  if (walk.position !== "schema") {
    const position = walk.position === "map" ? "schema" : "data";

    return Either.flatMap(spendJsonSchemaBudget(budget, cost), (remaining) =>
      measureEach(
        Array.map(entries, ([, value]) => [value, { ...inner, position }] as const),
        remaining,
      ),
    );
  }

  const embedsResource = record !== walk.root && Array.some(RESOURCE_KEYWORDS, hasString);

  if (embedsResource || Array.some(DYNAMIC_REFERENCE_KEYWORDS, hasString)) {
    return Either.left("unsupported-reference");
  }

  const children = Array.map(
    entries,
    ([key, value]) => [value, { ...inner, position: keywordPosition(key, value) }] as const,
  );

  return spendJsonSchemaBudget(budget, cost).pipe(
    Either.flatMap((remaining) => measureEach(children, remaining)),
    Either.flatMap((remaining) =>
      Predicate.isString(record.$ref)
        ? measureReference(record.$ref, remaining, walk)
        : Either.right(remaining),
    ),
  );
};

const measureValue = (
  value: unknown,
  budget: ReintersectAppJsonSchemaBudget,
  walk: Walk,
): Measured => {
  if (walk.nesting > MAX_NESTING) return Either.left("oversized");
  if (Predicate.isRecord(value)) return measureObject(value, budget, walk);
  if (!Array.isArray(value)) {
    return spendJsonSchemaBudget(budget, {
      nodes: 0,
      bytes: Predicate.isString(value) ? value.length + 2 : String(value).length,
    });
  }

  const inner = { ...walk, nesting: walk.nesting + 1 };

  return Either.flatMap(
    spendJsonSchemaBudget(budget, { nodes: value.length, bytes: value.length + 2 }),
    (remaining) =>
      measureEach(
        Array.map(value, (item) => [item, inner] as const),
        remaining,
      ),
  );
};

export const measureReintersectAppJsonSchema = (
  schema: unknown,
  budget: ReintersectAppJsonSchemaBudget,
) =>
  Either.flatMap(spendJsonSchemaBudget(budget, { nodes: 1, bytes: 0 }), (remaining) =>
    measureValue(schema, remaining, {
      root: schema,
      expanding: [schema],
      position: "schema",
      nesting: 0,
    }),
  );
