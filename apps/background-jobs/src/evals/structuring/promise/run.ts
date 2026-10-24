import type { DmModelRequest } from "#dmExtras/types";
import type {
  PromiseCallRecord,
  PromiseRunIdentity,
  PromiseRunRow,
} from "#evals/structuring/promise/artifact";
import type { PromiseExample, PromiseRunOptions } from "#evals/structuring/promise/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Cause, Console, Duration, Effect, Exit, Option, Ref, Schema } from "effect";
import { PROMISE_MIN_CONFIDENCE, PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { DmTaskModel } from "#dmExtras/model";
import { extractPromises } from "#dmExtras/promises/extract";
import { promiseJevModel } from "#dmExtras/promises/jevQuestions";
import { PromiseAnswerSchema } from "#dmExtras/promises/prompt";
import {
  PromiseLinesAnswerSchema,
  STANDALONE_PASS,
  unclearKeysOf,
} from "#dmExtras/promises/standalone";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { EVAL_ORGANIZATION_ID } from "#evals/structuring/assign/modelCalls";
import { FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { EMPTY_SETTLED, PROMISE_RUN_MODE } from "#evals/structuring/promise/artifact";
import { openProductionDoor, plannedDoorCalls, usesJevDoor } from "#evals/structuring/promise/door";
import { PROMISE_SET_VERSION, promiseExamples } from "#evals/structuring/promise/examples";
import { enforcePromiseGate, renderPromiseGate } from "#evals/structuring/promise/gate";
import { plannedPromiseCalls, promiseInputOf } from "#evals/structuring/promise/input";
import { settledOf } from "#evals/structuring/promise/outcome";
import { promiseIdentityLine, renderPromiseReport } from "#evals/structuring/promise/report";
import { promiseReportOf } from "#evals/structuring/promise/summary";
import { loadEvalTaskRoute } from "#evals/structuring/routes";

const FAILURE_TEXT_MAX = 600;

type CallLog = Ref.Ref<ReadonlyArray<PromiseCallRecord>>;

export const withRecordedCalls =
  (calls: CallLog) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const base = yield* DmTaskModel;

      return yield* Effect.provideService(
        effect,
        DmTaskModel,
        DmTaskModel.of({
          generate: <T, I extends Record<string, unknown>>(request: DmModelRequest<T, I>) =>
            Effect.gen(function* () {
              const [elapsed, response] = yield* Effect.timed(base.generate(request));

              const standalone = request.context.pass === STANDALONE_PASS;

              yield* Ref.update(
                calls,
                Array.append<PromiseCallRecord>({
                  call: request.call,
                  pass: standalone ? "standalone" : "promise",
                  unclear: standalone
                    ? Option.match(
                        Option.flatMap(
                          response.value,
                          Schema.decodeUnknownOption(PromiseLinesAnswerSchema),
                        ),
                        { onNone: () => [], onSome: unclearKeysOf },
                      )
                    : [],
                  provider: request.route.provider,
                  model: request.route.model,
                  reasoning: request.route.reasoning,
                  costUsd: Option.getOrNull(response.costUsd),
                  latencyMs: Duration.toMillis(elapsed),
                  promptChars: request.prompt.length,
                  answer: standalone
                    ? null
                    : Option.getOrNull(
                        Option.flatMap(
                          response.value,
                          Schema.decodeUnknownOption(PromiseAnswerSchema),
                        ),
                      ),
                }),
              );

              return response;
            }),
        }),
      );
    });

const runExample = (example: PromiseExample) =>
  Option.match(promiseInputOf(example), {
    onNone: () =>
      Effect.succeed<PromiseRunRow>({
        exampleId: example.id,
        outcome: "noTargets",
        failure: null,
        targetIds: [],
        doorFlagged: example.doorFlagged,
        calls: [],
        settled: EMPTY_SETTLED,
      }),
    onSome: (input) =>
      Effect.gen(function* () {
        const calls = yield* Ref.make<ReadonlyArray<PromiseCallRecord>>([]);

        const exit = yield* extractPromises({
          input,
          organizationId: EVAL_ORGANIZATION_ID,
          requestKey: `promise-eval-${example.id}`,
          privacy: example.source !== "circleChat",
        }).pipe(withRecordedCalls(calls), Effect.exit);
        const row = {
          exampleId: example.id,
          targetIds: Array.map(input.targets, ({ message }) => message.id),
          doorFlagged: example.doorFlagged,
          calls: yield* Ref.get(calls),
        };

        return Exit.match(exit, {
          onFailure: (cause): PromiseRunRow => ({
            ...row,
            outcome: "failed",
            failure: Cause.pretty(cause).slice(0, FAILURE_TEXT_MAX),
            settled: EMPTY_SETTLED,
          }),
          onSuccess: (settlement): PromiseRunRow => ({
            ...row,
            outcome: "ran",
            failure: null,
            settled: settledOf(settlement),
          }),
        });
      }),
  });

export const runPromiseExamples = (examples: ReadonlyArray<PromiseExample>) =>
  Effect.forEach(examples, runExample, { concurrency: FRONTIER_CONCURRENCY });

const plannedRun = Effect.fn("evals.structuring.promise.planned")(function* ({
  set,
  door,
}: Pick<PromiseRunOptions, "set" | "door">) {
  const { primary } = yield* loadEvalTaskRoute("promise");
  const jevModel = yield* promiseJevModel;

  const examples = promiseExamples(set);
  const doorExamples = Array.filter(examples, (example) => usesJevDoor(door, example));
  const widest = Array.map(examples, (example) =>
    usesJevDoor(door, example)
      ? { ...example, doorFlagged: Array.map(example.messages, ({ id }) => id) }
      : example,
  );

  return {
    route: primary,
    examples,
    calls: [
      ...plannedPromiseCalls({ examples: widest, route: primary, label: `promise ${set}` }),
      ...plannedDoorCalls(jevModel, doorExamples),
    ],
  };
});

export const estimatePromiseRun = (options: PromiseRunOptions) =>
  Effect.flatMap(plannedRun(options), ({ calls }) => gatePaidRun({ calls, allowPaid: false }));

export const runPromisePaid = Effect.fn("evals.structuring.promise.run")(function* (
  options: PromiseRunOptions,
) {
  const planned = yield* plannedRun(options);

  yield* gatePaidRun({ calls: planned.calls, allowPaid: options.allowPaid });

  const { route } = planned;
  const examples = yield* Effect.if(options.door === "production", {
    onTrue: () => openProductionDoor(planned.examples),
    onFalse: () => Effect.succeed(planned.examples),
  });
  const rows = yield* runPromiseExamples(examples);
  const report = promiseReportOf({
    set: options.set,
    examples,
    rows,
    minConfidence: PROMISE_MIN_CONFIDENCE,
    productionMinConfidence: PROMISE_MIN_CONFIDENCE,
  });
  const identity: PromiseRunIdentity = {
    set: options.set,
    examplesVersion: PROMISE_SET_VERSION,
    promptVersion: PROMISE_PROMPT_VERSION,
    contract: STRUCTURING_CONTRACT_VERSION,
    minConfidence: PROMISE_MIN_CONFIDENCE,
    door: options.door,
    route: { provider: route.provider, model: route.model, reasoning: route.reasoning },
  };
  const name = yield* timestampedName(`promise-${options.set}`);
  const artifact = yield* writeRunArtifact({
    directory: Option.getOrElse(options.out, () => `${suiteDirectory("promise")}/${name}`),
    artifact: {
      mode: PROMISE_RUN_MODE,
      identity,
      integrity: report.integrity,
      score: report.score,
      sweep: report.sweep,
      gate: report.gate,
      rows,
    },
  });

  yield* Console.log(
    Array.join(
      [
        `structuring promise run: ${promiseIdentityLine(identity)}`,
        ...renderPromiseReport(report),
        `artifact ${artifact}`,
        renderPromiseGate(report.gate),
      ],
      "\n",
    ),
  );

  yield* enforcePromiseGate(report.gate);

  return report;
});
