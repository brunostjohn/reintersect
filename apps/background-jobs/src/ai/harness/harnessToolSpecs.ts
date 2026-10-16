import type {
  HarnessJsonObject,
  HarnessToolSpec,
  HarnessToolSpecsPayload,
} from "@reintersect/database";
import type { JSONSchema7, ToolSet } from "ai";
import { asSchema, jsonSchema, tool } from "ai";
import { Array, Effect, Match, Option, Order, Predicate, pipe, Record } from "effect";
import { canonicalJsonObject } from "#ai/approvals/canonicalJson";

type HarnessTool = ToolSet[string];

type HarnessFunctionTool = Exclude<HarnessTool, { readonly type: "provider" }>;

export const HARNESS_TOOL_UNAVAILABLE_MESSAGE =
  "This tool is no longer available in this conversation.";

const EMPTY_INPUT_SCHEMA: HarnessJsonObject = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const BY_NAME = Order.mapInput(Order.string, (spec: HarnessToolSpec) => spec.name);

const specInputSchema = (schema: unknown) =>
  Match.value(schema).pipe(
    Match.when(Predicate.isRecord, (record) => canonicalJsonObject(record)),
    Match.orElse(() => EMPTY_INPUT_SCHEMA),
  );

export const harnessToolSpecs = Effect.fn("ai.harness.toolSpecs")(function* (tools: ToolSet) {
  const specs = yield* Effect.forEach(Record.toEntries(tools), ([name, candidate]) =>
    Effect.promise(async () => await asSchema(candidate.inputSchema).jsonSchema).pipe(
      Effect.map((schema) => ({
        name,
        description: Option.liftPredicate(candidate.description, Predicate.isString).pipe(
          Option.getOrElse(() => ""),
        ),
        inputSchema: specInputSchema(schema),
      })),
    ),
  );

  return Array.sort(specs, BY_NAME);
});

const isFunctionTool = (candidate: HarnessTool): candidate is HarnessFunctionTool =>
  candidate.type !== "provider";

const frozenTool = (spec: HarnessToolSpec, current: Option.Option<HarnessTool>): HarnessTool =>
  Option.match(Option.filter(current, isFunctionTool), {
    onNone: () =>
      tool({
        description: spec.description,
        inputSchema: jsonSchema(spec.inputSchema as JSONSchema7),
        execute: () => HARNESS_TOOL_UNAVAILABLE_MESSAGE,
      }),
    onSome: (handler) => ({
      ...handler,
      description: spec.description,
      inputSchema: jsonSchema(spec.inputSchema as JSONSchema7, {
        validate: asSchema(handler.inputSchema).validate,
      }),
    }),
  });

export interface FreezeHarnessToolsetOptions {
  readonly frozen: Option.Option<HarnessToolSpecsPayload>;
  readonly current: ToolSet;
}

export const freezeHarnessToolset = Effect.fn("ai.harness.freezeToolset")(function* ({
  frozen,
  current,
}: FreezeHarnessToolsetOptions) {
  const specs = yield* Option.match(frozen, {
    onNone: () => harnessToolSpecs(current),
    onSome: (stored) =>
      Effect.succeed(
        pipe(
          stored,
          Array.map((spec) => ({ ...spec, inputSchema: canonicalJsonObject(spec.inputSchema) })),
          Array.sort(BY_NAME),
        ),
      ),
  });

  return {
    specs,
    tools: Record.fromEntries(
      Array.map(
        specs,
        (spec) => [spec.name, frozenTool(spec, Record.get(current, spec.name))] as const,
      ),
    ),
  };
});
