import type { BlockSpec } from "#app/specTypes";
import type { JsonSchema } from "./jsonSchema";
import { Array, Effect, Either, Option, Predicate, pipe, Record, Schema } from "effect";
import { errorFinding, warningFinding } from "./findings";
import {
  canonicalJson,
  convertSchema,
  propertiesOf,
  resolveSchema,
  schemaList,
} from "./jsonSchema";
import { sampleIn } from "./sample";
import { checkValue } from "./validate";

interface CrossFieldBreak {
  readonly key: string;
  readonly value: unknown;
  readonly issues: ReadonlyArray<string>;
}

const BooleanSchema = Schema.Boolean;

const alternativesOf = (root: JsonSchema, property: JsonSchema) => {
  const resolved = resolveSchema(root, property);
  const enumValues = Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(resolved.enum);
  const samples = Array.getSomes([
    sampleIn(root, resolved, "full"),
    sampleIn(root, resolved, "minimal"),
  ]);

  return Option.match(enumValues, {
    onSome: (values) => values,
    onNone: () =>
      resolved.type === "boolean" || Schema.is(BooleanSchema)(resolved.const)
        ? [true, false]
        : samples,
  });
};

const isPropertyIssue = (key: string) => (issue: string) =>
  issue.startsWith(`${key}:`) || issue.startsWith(`${key}.`);

interface BreakOptions {
  readonly block: BlockSpec;
  readonly base: Readonly<Record<string, unknown>>;
  readonly key: string;
  readonly value: unknown;
}

const breakFor = ({ base, block, key, value }: BreakOptions) =>
  Effect.map(
    checkValue({ schema: block.state, value: { ...base, [key]: value }, target: "state" }),
    (result) =>
      pipe(
        Either.getLeft(result),
        Option.filter((issues) => !Array.every(issues, isPropertyIssue(key))),
        Option.map((issues): CrossFieldBreak => ({ key, value, issues })),
      ),
  );

interface CrossFieldOptions {
  readonly block: BlockSpec;
  readonly input: JsonSchema;
  readonly base: Readonly<Record<string, unknown>>;
}

const crossFieldBreaks = ({ base, block, input }: CrossFieldOptions) =>
  Effect.forEach(Record.toEntries(propertiesOf(input, input)), ([key, property]) =>
    pipe(
      alternativesOf(input, property),
      Array.dedupeWith((left, right) => canonicalJson(left) === canonicalJson(right)),
      Array.filter((value) => canonicalJson(value) !== canonicalJson(base[key])),
      (values) => Effect.forEach(values, (value) => breakFor({ base, block, key, value })),
      Effect.map((breaks) => Array.head(Array.getSomes(breaks))),
    ),
  ).pipe(Effect.map(Array.getSomes));

const crossFieldFinding = (block: BlockSpec, breaks: ReadonlyArray<CrossFieldBreak>) =>
  Option.map(Array.head(breaks), (first) =>
    warningFinding({
      code: "state-cross-field",
      message: `Block "${block.type}" state has rules that span fields: setting "${first.key}" to ${canonicalJson(first.value)} on its own made the state invalid (${Array.join(first.issues, "; ")}).`,
      hint: "update() merges one level deep and Reintersect checks the merged state. Change related fields together, or use replace() for those changes.",
    }),
  );

const isObjectShape = (schema: JsonSchema) =>
  schema.type === "object" || Predicate.isRecord(schema.properties);

const objectAlternatives = (input: JsonSchema) => {
  const resolved = resolveSchema(input, input);

  return Array.filter(
    [...schemaList(resolved.anyOf), ...schemaList(resolved.oneOf)],
    (alternative) => isObjectShape(resolveSchema(input, alternative)),
  );
};

const unionFinding = (block: BlockSpec, input: JsonSchema) =>
  Option.liftPredicate(
    warningFinding({
      code: "state-union",
      message: `Block "${block.type}" state is a union of shapes, and update() merges one level deep, so moving between shapes can leave fields from the old one.`,
      hint: "Use replace() when the state changes shape.",
    }),
    () => objectAlternatives(input).length > 1,
  );

const blockStateFindings = Effect.fn("cli.check.blockState")(function* (block: BlockSpec) {
  const initial = yield* checkValue({
    schema: block.state,
    value: block.initialState,
    target: "state",
  });

  if (Either.isLeft(initial)) {
    return [
      errorFinding({
        code: "state-initial-invalid",
        message: `Block "${block.type}" initialState doesn't match its state schema: ${Array.join(initial.left, "; ")}`,
        hint: "Fix initialState so new blocks start valid.",
      }),
    ];
  }

  const input = Either.getRight(convertSchema(block.state, "input"));
  const base = Option.liftPredicate(block.initialState, Predicate.isRecord);

  if (Option.isNone(input) || Option.isNone(base)) return [];

  const breaks = yield* crossFieldBreaks({ block, input: input.value, base: base.value });

  return Array.getSomes([unionFinding(block, input.value), crossFieldFinding(block, breaks)]);
});

export const stateFindings = Effect.fn("cli.check.state")(function* (
  blocks: ReadonlyArray<BlockSpec>,
) {
  const findings = yield* Effect.forEach(blocks, blockStateFindings);

  return Array.flatten(findings);
});
