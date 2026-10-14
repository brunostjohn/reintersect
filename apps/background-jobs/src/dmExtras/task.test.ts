import type { DmModelRequest, DmModelResponse, DmTaskCall } from "./types.ts";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { DmTaskModel } from "./model.ts";
import { MALFORMED_DM_ANSWER, runDmTask } from "./task.ts";

const VerdictSchema = Schema.Struct({ verdict: Schema.Literal("yes", "no") });

const PROMPT = "Did they agree?";

const NO_IS_WRONG = "verdict can't be no";

const CALL_COST_USD = 0.002;

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

interface SeenCall {
  readonly call: DmTaskCall;
  readonly prompt: string;
}

const scriptedModel = (answers: ReadonlyArray<unknown>, seen: Ref.Ref<ReadonlyArray<SeenCall>>) =>
  DmTaskModel.of({
    generate: <A, I extends Record<string, unknown>>({
      call,
      prompt,
      schema,
    }: DmModelRequest<A, I>) =>
      Ref.getAndUpdate(seen, Array.append({ call, prompt })).pipe(
        Effect.map(
          (before): DmModelResponse<A> => ({
            value: Schema.decodeUnknownOption(schema)(answers[before.length]),
            costUsd: Option.some(CALL_COST_USD),
          }),
        ),
      ),
  });

interface RunOptions {
  readonly organizationId: string;
  readonly answers: ReadonlyArray<unknown>;
}

const run = Effect.fn("test.runDmTask")(function* ({ organizationId, answers }: RunOptions) {
  const seen = yield* Ref.make<ReadonlyArray<SeenCall>>([]);

  const result = yield* runDmTask({
    spec: {
      schema: VerdictSchema,
      prompt: PROMPT,
      promptName: "dm_task_test",
      promptVersion: "test-1",
      problems: ({ verdict }) => (verdict === "no" ? [NO_IS_WRONG] : []),
    },
    context: { organizationId, task: "settled", scope: "dm", pass: "dm", privacy: true },
    requestKey: `request-${organizationId}`,
  }).pipe(
    Effect.provideService(DmTaskModel, scriptedModel(answers, seen)),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

  return { result, calls: yield* Ref.get(seen) };
});

describe("runDmTask", () => {
  it.effect(
    "returns the first answer when it passes its checks and keeps the call's cost",
    () =>
      Effect.gen(function* () {
        const { result, calls } = yield* run({
          organizationId: "org_dm_task_first",
          answers: [{ verdict: "yes" }],
        });

        expect({ answer: result.answer, problems: result.problems }).toStrictEqual({
          answer: Option.some({ verdict: "yes" }),
          problems: [],
        });
        expect(calls).toStrictEqual([{ call: "initial", prompt: PROMPT }]);
        expect(result.costUsd).toStrictEqual(Option.some(CALL_COST_USD));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks once more with the problems when the first answer fails its checks",
    () =>
      Effect.gen(function* () {
        const { result, calls } = yield* run({
          organizationId: "org_dm_task_repair",
          answers: [{ verdict: "no" }, { verdict: "yes" }],
        });

        expect({ answer: result.answer, problems: result.problems }).toStrictEqual({
          answer: Option.some({ verdict: "yes" }),
          problems: [],
        });
        expect({
          first: result.first,
          firstProblems: result.firstProblems,
          last: result.last,
          repaired: result.repaired,
        }).toStrictEqual({
          first: Option.some({ verdict: "no" }),
          firstProblems: [NO_IS_WRONG],
          last: Option.some({ verdict: "yes" }),
          repaired: true,
        });
        expect(Array.map(calls, ({ call }) => call)).toStrictEqual(["initial", "repair"]);
        expect(calls[1]?.prompt).toContain(PROMPT);
        expect(calls[1]?.prompt).toContain(`- ${NO_IS_WRONG}`);
        expect(calls[1]?.prompt).toContain('Previous answer: {"verdict":"no"}');
        expect(Option.getOrElse(result.costUsd, () => 0)).toBeCloseTo(2 * CALL_COST_USD);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives no answer when the repair fails the same checks",
    () =>
      Effect.gen(function* () {
        const { result, calls } = yield* run({
          organizationId: "org_dm_task_unrepaired",
          answers: [{ verdict: "no" }, { verdict: "no" }],
        });

        expect({ answer: result.answer, problems: result.problems }).toStrictEqual({
          answer: Option.none(),
          problems: [NO_IS_WRONG],
        });
        expect(result.last).toStrictEqual(Option.some({ verdict: "no" }));
        expect(calls).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives no answer when the model never returns the requested shape",
    () =>
      Effect.gen(function* () {
        const { result, calls } = yield* run({
          organizationId: "org_dm_task_malformed",
          answers: ["maybe", { verdict: "perhaps" }],
        });

        expect({ answer: result.answer, problems: result.problems }).toStrictEqual({
          answer: Option.none(),
          problems: [MALFORMED_DM_ANSWER],
        });
        expect(calls).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
