import type {
  ReintersectAppJsonSchemaBudget,
  ReintersectAppJsonSchemaComplexity,
  ReintersectAppManifest,
} from "./types";
import { Array, Either, Option } from "effect";
import { measureReintersectAppJsonSchema, spendJsonSchemaBudget } from "./jsonSchemaMeasure";

export const REINTERSECT_APP_JSON_SCHEMA_BUDGET: ReintersectAppJsonSchemaBudget = {
  nodes: 5000,
  bytes: 256 * 1024,
};

export const REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET: ReintersectAppJsonSchemaBudget = {
  nodes: 50_000,
  bytes: 2 * 1024 * 1024,
};

interface ManifestJsonSchema {
  readonly path: ReadonlyArray<string | number>;
  readonly schema: unknown;
}

interface ManifestJsonSchemaFinding extends ManifestJsonSchema {
  readonly complexity: ReintersectAppJsonSchemaComplexity;
  readonly message: string;
}

const schemaLimit = ({ nodes, bytes }: ReintersectAppJsonSchemaBudget) =>
  `${nodes.toLocaleString("en-US")} nodes and ${bytes / 1024} KB`;

const COMPLEXITY_MESSAGES: Record<ReintersectAppJsonSchemaComplexity, string> = {
  cyclic:
    "This JSON Schema refers back to itself through $ref; recursive schemas are not supported",
  oversized: `This JSON Schema is too large once its $ref references are expanded: at most ${schemaLimit(REINTERSECT_APP_JSON_SCHEMA_BUDGET)} per schema, ${schemaLimit(REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET)} per app`,
  "unsupported-reference":
    'Use local $ref pointers such as "#/$defs/Name"; remote references, $dynamicRef, $recursiveRef and nested $id are not supported',
};

const manifestJsonSchemas = (
  manifest: ReintersectAppManifest,
): ReadonlyArray<ManifestJsonSchema> => [
  ...Option.match(Option.fromNullable(manifest.installConfig), {
    onNone: () => [],
    onSome: (schema) => [{ path: ["installConfig"], schema }],
  }),
  ...Array.flatMap(manifest.blocks, (block, blockIndex) => [
    { path: ["blocks", blockIndex, "props"], schema: block.props },
    { path: ["blocks", blockIndex, "state"], schema: block.state },
    ...Array.flatMap(block.actions, (action, actionIndex) =>
      Array.filterMap(["args", "input"] as const, (field) =>
        Option.map(Option.fromNullable(action[field]), (schema) => ({
          path: ["blocks", blockIndex, "actions", actionIndex, field],
          schema,
        })),
      ),
    ),
  ]),
];

export const manifestJsonSchemaComplexity = (manifest: ReintersectAppManifest) => {
  const start: Either.Either<ReintersectAppJsonSchemaBudget, ManifestJsonSchemaFinding> =
    Either.right(REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET);

  return Either.getLeft(
    Array.reduce(manifestJsonSchemas(manifest), start, (measured, entry) =>
      Either.flatMap(measured, (manifestBudget) =>
        measureReintersectAppJsonSchema(entry.schema, REINTERSECT_APP_JSON_SCHEMA_BUDGET).pipe(
          Either.flatMap((remaining) =>
            spendJsonSchemaBudget(manifestBudget, {
              nodes: REINTERSECT_APP_JSON_SCHEMA_BUDGET.nodes - remaining.nodes,
              bytes: REINTERSECT_APP_JSON_SCHEMA_BUDGET.bytes - remaining.bytes,
            }),
          ),
          Either.mapLeft((complexity) => ({
            ...entry,
            complexity,
            message: COMPLEXITY_MESSAGES[complexity],
          })),
        ),
      ),
    ),
  );
};
