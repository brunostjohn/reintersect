import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DECISION_PIPELINE_VERSION } from "@reintersect/decisions";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Schema, TestClock } from "effect";
import { captureDecisionRunTrace, decisionRunTraceInit } from "#decisions/observability";

const run = {
  id: "run-1",
  postId: "post-1",
  createdAt: new Date(0),
  failureReason: "We couldn't finish this decision cleanly.",
  post: { teamId: "team-1" },
  requestedByMember: { userId: "user-1", organizationId: "org-1" },
};

class DatabaseUnavailable extends Schema.TaggedError<DatabaseUnavailable>()(
  "DatabaseUnavailable",
  {},
) {}

const testLayer = (findUniqueOrThrow: () => Effect.Effect<unknown, unknown>) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      teamMessageBoardPostDecisionRun: { findUniqueOrThrow },
    } as never),
    AiObservabilityTestLayer,
  );

describe("decisionRunTraceInit", () => {
  it("identifies the requesting member and groups by organization and team", () => {
    expect(decisionRunTraceInit(run)).toEqual({
      name: "decision_run",
      traceId: "run-1",
      sessionId: "post-1",
      distinctId: "user-1",
      groups: { organization: "org-1", team: "team-1" },
      startedAt: 0,
      properties: {
        feature: "decisions",
        decision_run_id: "run-1",
        post_id: "post-1",
        team_id: "team-1",
        pipeline_version: DECISION_PIPELINE_VERSION,
      },
    });
  });

  it("stays anonymous when the requesting member is gone", () => {
    const init = decisionRunTraceInit({ ...run, requestedByMember: null });

    expect(init.distinctId).toBeUndefined();
    expect(init.groups).toEqual({ team: "team-1" });
  });
});

describe("captureDecisionRunTrace", () => {
  it.effect("emits one failed decision_run trace measured from the run's creation", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* TestClock.adjust("5 seconds");
      yield* captureDecisionRunTrace({
        decisionRunId: "run-1",
        status: "failed",
        failureCode: "extraction-failed",
      });

      const events = yield* posthog.getCapturedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        distinctId: "user-1",
        event: "$ai_trace",
        groups: { organization: "org-1", team: "team-1" },
        timestamp: new Date(0),
        properties: {
          $ai_trace_id: "run-1",
          $ai_session_id: "post-1",
          $ai_span_name: "decision_run",
          $ai_latency: 5,
          $ai_output_state: { status: "failed", failure_code: "extraction-failed" },
          $ai_is_error: true,
          $ai_error: {
            tag: "extraction-failed",
            message: "We couldn't finish this decision cleanly.",
          },
          outcome: "failed",
          feature: "decisions",
          decision_run_id: "run-1",
          post_id: "post-1",
          team_id: "team-1",
        },
      });
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(run)))),
  );

  it.effect("marks published runs as responded", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* captureDecisionRunTrace({
        decisionRunId: "run-1",
        status: "published",
        failureCode: null,
      });

      const [trace] = yield* posthog.getCapturedEvents;

      expect(trace?.properties).toMatchObject({
        $ai_output_state: { status: "published", failure_code: null },
        $ai_is_error: false,
        outcome: "responded",
      });
      expect(trace?.properties).not.toHaveProperty("$ai_error");
    }).pipe(Effect.provide(testLayer(() => Effect.succeed(run)))),
  );

  it.effect("swallows a failed run reload", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* captureDecisionRunTrace({
        decisionRunId: "run-1",
        status: "published",
        failureCode: null,
      });

      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(() => Effect.fail(new DatabaseUnavailable())))),
  );
});
