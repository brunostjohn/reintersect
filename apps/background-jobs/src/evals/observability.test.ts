import { describe, expect, it } from "@effect/vitest";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Effect, Schema } from "effect";
import { withEvalCaseTrace } from "#evals/observability";

class Boom extends Schema.TaggedError<Boom>()("Boom", { message: Schema.String }) {}

const provideEvalRun = provideTestAiTrace({
  traceId: "eval-run-1",
  sessionId: "eval-run-1",
  distinctId: undefined,
  groups: undefined,
  source: "eval",
  properties: { eval_run_id: "eval-run-1", eval_command: "extract-corpus" },
});

describe("withEvalCaseTrace", () => {
  it.effect("is a no-op without an eval run context", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const value = yield* Effect.succeed("ok").pipe(withEvalCaseTrace("fixture-01"));

      expect(value).toBe("ok");
      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("opens one anonymous trace per case under the eval run", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const value = yield* Effect.succeed("ok").pipe(
        withEvalCaseTrace("fixture-01"),
        provideEvalRun,
      );

      const [trace] = yield* posthog.getCapturedEvents;

      expect(value).toBe("ok");
      expect(trace).toMatchObject({
        event: "$ai_trace",
        properties: {
          $ai_span_name: "eval_case",
          $ai_session_id: "eval-run-1",
          $process_person_profile: false,
          source: "eval",
          eval_run_id: "eval-run-1",
          eval_command: "extract-corpus",
          fixture: "fixture-01",
          outcome: "responded",
        },
      });
      expect(trace?.properties?.$ai_trace_id).not.toBe("eval-run-1");
      expect(trace?.distinctId).toBe(trace?.properties?.$ai_trace_id);
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("records a failed case without changing its error", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const error = yield* Effect.fail(new Boom({ message: "nope" })).pipe(
        withEvalCaseTrace("fixture-02"),
        provideEvalRun,
        Effect.flip,
      );

      const [trace] = yield* posthog.getCapturedEvents;

      expect(error._tag).toBe("Boom");
      expect(trace?.properties).toMatchObject({
        fixture: "fixture-02",
        outcome: "failed",
        $ai_error: { tag: "Boom", message: "nope" },
      });
    }).pipe(Effect.provide(AiObservabilityTestLayer)),
  );
});
