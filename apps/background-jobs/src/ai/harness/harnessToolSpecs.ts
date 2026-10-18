import type {
  HarnessJsonObject,
  HarnessToolSpec,
  HarnessToolSpecsPayload,
} from "@reintersect/database";
import type { ToolSet } from "ai";
import { asSchema } from "ai";
import { Array, Effect, Match, Option, Order, Predicate, Record } from "effect";
import { canonicalJsonObject, canonicalJsonText } from "#ai/approvals/canonicalJson";
import { HarnessSessions } from "#services/harnessSessions";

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

const specsText = (specs: HarnessToolSpecsPayload) => canonicalJsonText(Array.sort(specs, BY_NAME));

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

export interface RecordHarnessToolsetOptions {
  readonly conversationId: string;
  readonly stored: Option.Option<HarnessToolSpecsPayload>;
  readonly tools: ToolSet;
}

export const recordHarnessToolset = Effect.fn("ai.harness.recordToolset")(function* ({
  conversationId,
  stored,
  tools,
}: RecordHarnessToolsetOptions) {
  const sessions = yield* HarnessSessions;

  const specs = yield* harnessToolSpecs(tools);
  const changed = Option.exists(stored, (previous) => specsText(previous) !== specsText(specs));

  yield* Effect.annotateCurrentSpan({
    "harness.tools.count": specs.length,
    "harness.tools.changed": changed,
  });
  yield* Effect.when(sessions.recordToolSpecs({ conversationId, toolSpecs: specs }), () => changed);

  return specs;
});
