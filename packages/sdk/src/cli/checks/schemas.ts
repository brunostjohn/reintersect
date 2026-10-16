import type { ReintersectSchema } from "#app/schemaTypes";
import type { ActionSpec, AppSpec } from "#app/specTypes";
import type { JsonSchema } from "./jsonSchema";
import type { SchemaTarget } from "./validate";
import { Array, Effect, Either, Option, Predicate, pipe, Record } from "effect";
import { isSecretSpec } from "#app/needs";
import { errorFinding, warningFinding } from "./findings";
import { canonicalJson, convertSchema, propertiesOf, withoutKeywords } from "./jsonSchema";
import { sampleOf } from "./sample";
import { unconvertibleSchema } from "./unconvertible";
import { checkValue } from "./validate";

export interface SchemaEntry {
  readonly label: string;
  readonly target: Exclude<SchemaTarget, "result">;
  readonly schema: ReintersectSchema;
}

const actionEntries = (owner: string, action: ActionSpec): ReadonlyArray<SchemaEntry> => [
  ...(action.args === undefined
    ? []
    : [
        {
          label: `${owner} action "${action.name}" args`,
          target: "args" as const,
          schema: action.args,
        },
      ]),
  ...(action.input === undefined
    ? []
    : [
        {
          label: `${owner} action "${action.name}" input`,
          target: "input" as const,
          schema: action.input,
        },
      ]),
];

const schemaEntries = (spec: AppSpec): ReadonlyArray<SchemaEntry> => [
  ...Array.flatMap(spec.blocks, (block) => [
    { label: `Block "${block.type}" props`, target: "props" as const, schema: block.props },
    { label: `Block "${block.type}" state`, target: "state" as const, schema: block.state },
    ...Array.flatMap(Record.values(block.actions), (action) =>
      actionEntries(`Block "${block.type}"`, action),
    ),
  ]),
  ...(spec.options.installConfig === undefined
    ? []
    : [{ label: "installConfig", target: "config" as const, schema: spec.options.installConfig }]),
  ...Array.filterMap(Record.toEntries(spec.options.env), ([key, envSpec]) =>
    isSecretSpec(envSpec)
      ? Option.none()
      : Option.some({ label: `Env variable ${key}`, target: "env" as const, schema: envSpec }),
  ),
];

const stateShapeFindings = (entry: SchemaEntry, input: JsonSchema) =>
  Either.match(convertSchema(entry.schema, "output"), {
    onLeft: (message) => [
      errorFinding({
        code: "state-transform",
        message: `${entry.label} transforms values when it parses them: ${message}`,
        hint: "Reintersect stores state exactly as your handlers return it. Remove the transform, or build the app with @reintersect/sdk/effect/app, where state can transform.",
      }),
    ],
    onRight: (output) =>
      canonicalJson(withoutKeywords(input)) === canonicalJson(withoutKeywords(output))
        ? []
        : [
            errorFinding({
              code: "state-transform",
              message: `${entry.label} has a different shape after parsing than before, so stored state won't match what your code reads.`,
              hint: "Remove transforms and coercions from the state schema.",
            }),
          ],
  });

const defaultOf = (property: JsonSchema) =>
  Option.liftPredicate(property, (value) => "default" in value).pipe(
    Option.map(({ default: value }) => value),
  );

interface RuntimeDefaultOptions {
  readonly entry: SchemaEntry;
  readonly input: JsonSchema;
  readonly key: string;
}

const runtimeDefault = ({ entry, input, key }: RuntimeDefaultOptions) =>
  pipe(
    sampleOf(input, "minimal"),
    Option.filter(Predicate.isRecord),
    Option.match({
      onNone: () => Effect.succeed(Option.none<unknown>()),
      onSome: (sample) =>
        Effect.map(
          checkValue({
            schema: entry.schema,
            value: Record.remove(sample, key),
            target: entry.target,
          }),
          (result) =>
            pipe(
              Either.getRight(result),
              Option.filter(Predicate.isRecord),
              Option.map((output) => output[key]),
            ),
        ),
    }),
  );

const defaultFindings = (entry: SchemaEntry, input: JsonSchema) => {
  const again = Either.getOrElse(convertSchema(entry.schema, "input"), () => input);
  const declared = Record.filterMap(propertiesOf(input, input), defaultOf);
  const repeated = Record.filterMap(propertiesOf(again, again), defaultOf);

  return Effect.forEach(Record.toEntries(declared), ([key, value]) =>
    Effect.map(runtimeDefault({ entry, input, key }), (runtime) => {
      const computed = Option.exists(
        Record.get(repeated, key),
        (other) => canonicalJson(other) !== canonicalJson(value),
      );
      const drifted = Option.exists(
        runtime,
        (filled) => canonicalJson(filled) !== canonicalJson(value),
      );
      const message = computed
        ? `${entry.label}: the default of "${key}" is computed, so its JSON Schema captures one arbitrary value.`
        : `${entry.label}: "${key}" defaults to ${canonicalJson(Option.getOrUndefined(runtime))} at runtime, but its JSON Schema says ${canonicalJson(value)}.`;

      return Option.liftPredicate(
        warningFinding({
          code: "default-drift",
          message,
          hint: "Reintersect fills forms and validates with the JSON Schema default. Use a constant default.",
        }),
        () => computed || drifted,
      );
    }),
  ).pipe(Effect.map(Array.getSomes));
};

const entryFindings = (entry: SchemaEntry, family: AppSpec["options"]["family"]) =>
  Either.match(convertSchema(entry.schema, "input"), {
    onLeft: (detail) =>
      Effect.succeed([
        errorFinding({
          code: "schema-json-failed",
          ...unconvertibleSchema({
            label: entry.label,
            vendor: entry.schema["~standard"].vendor,
            detail,
          }),
        }),
      ]),
    onRight: (input) =>
      Effect.map(defaultFindings(entry, input), (drift) => [
        ...(entry.target === "state" && family === "async" ? stateShapeFindings(entry, input) : []),
        ...drift,
      ]),
  });

export const schemaFindings = Effect.fn("cli.check.schemas")(function* (spec: AppSpec) {
  const findings = yield* Effect.forEach(schemaEntries(spec), (entry) =>
    entryFindings(entry, spec.options.family),
  );

  return Array.flatten(findings);
});
