import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DECISION_PIPELINE_VERSION } from "@reintersect/decisions";
import {
  AiObservabilityTestLayer,
  AnalyticsTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { isCurrentDecisionCheckpoint, loadActiveDecisionRun } from "./runState";

const sentry = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  scope: {
    setContext: vi.fn(),
    setTag: vi.fn(),
  },
}));

vi.mock("@sentry/node", () => ({
  captureMessage: sentry.captureMessage,
  withScope: (run: (scope: typeof sentry.scope) => void) => run(sentry.scope),
}));

interface DecisionRunOverrides {
  pipelineVersion?: string;
  privateData?: null;
  requestedByMemberId?: string | null;
  status?: "failed" | "gathering" | "publishing";
}

const makeRun = ({
  pipelineVersion = DECISION_PIPELINE_VERSION,
  privateData,
  requestedByMemberId = "member-1",
  status = "gathering",
}: DecisionRunOverrides = {}) => ({
  id: "run-1",
  postId: "post-1",
  createdAt: new Date(0),
  requestedByMemberId,
  requestedByMember: { userId: "user-1", organizationId: "org-1" },
  status,
  post: { latestDecisionRunId: "run-1", teamId: "team-1" },
  privateData:
    privateData === null
      ? null
      : {
          composition: null,
          conversation: null,
          extraction: null,
          pipelineVersion,
        },
});

const makePrismaLayer = (run: ReturnType<typeof makeRun>) => {
  const updateMany = vi.fn((_input: unknown) => Effect.succeed({ count: 1 }));
  const updatePrivate = vi.fn((_input: unknown) => Effect.succeed(run.privateData));
  const initializedPrivateData = {
    anchorReplyId: "reply-1",
    composition: null,
    conversation: null,
    extraction: null,
    pipelineVersion: DECISION_PIPELINE_VERSION,
  };
  const upsertPrivate = vi.fn((_input: unknown) => Effect.succeed(initializedPrivateData));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      teamMessageBoardPostDecisionRun: {
        findUniqueOrThrow: vi.fn(() => Effect.succeed(run)),
        updateMany,
      },
      teamMessageBoardPostDecisionRunPrivate: {
        update: updatePrivate,
        upsert: upsertPrivate,
      },
    } as never),
    AiObservabilityTestLayer,
    AnalyticsTestLayer,
  );

  return { layer, updateMany, updatePrivate, upsertPrivate };
};

describe("decision run versions", () => {
  beforeEach(() => {
    sentry.captureMessage.mockClear();
    sentry.scope.setContext.mockClear();
    sentry.scope.setTag.mockClear();
  });

  it.effect("loads a run created for the current pipeline", () => {
    const run = makeRun();
    const { layer, updateMany } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun({ decisionRunId: run.id });

      expect(Option.getOrThrow(loaded)).toEqual(run);
      expect(updateMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("dies when an active run has no resolver", () => {
    const run = makeRun({ requestedByMemberId: null });
    const { layer } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const exit = yield* loadActiveDecisionRun({ decisionRunId: run.id }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(Cause.pretty(exit.cause)).toContain("Decision run has no resolver");
      }
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails a stale run before decoding its checkpoints", () => {
    const run = makeRun({ pipelineVersion: "stale" });
    const { layer, updateMany, updatePrivate, upsertPrivate } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const loaded = yield* loadActiveDecisionRun({
        decisionRunId: run.id,
        initializePrivateData: { anchorReplyId: "reply-1" },
      });
      const [trace] = yield* posthog.getCapturedEvents;

      expect(Option.isNone(loaded)).toBe(true);
      expect(upsertPrivate).not.toHaveBeenCalled();
      expect(updateMany).toHaveBeenCalledOnce();
      expect(updateMany.mock.calls[0]?.[0]).toEqual({
        where: expect.any(Object),
        data: {
          status: "failed",
          failureReason:
            "Decision processing was updated while this run was in progress. Try again.",
          completedAt: expect.any(Date),
        },
      });
      expect(updatePrivate).toHaveBeenCalledWith({
        where: { runId: "run-1" },
        data: { failureCode: "pipeline-version-mismatch" },
      });
      expect(sentry.scope.setTag).toHaveBeenCalledWith(
        "decision.pipeline_issue",
        "version_mismatch",
      );
      expect(sentry.scope.setContext).toHaveBeenCalledWith("decision_pipeline", {
        currentVersion: DECISION_PIPELINE_VERSION,
        decisionRunId: "run-1",
        postId: "post-1",
        storedVersion: "stale",
      });
      expect(sentry.captureMessage).toHaveBeenCalledWith(
        "Decision pipeline version mismatch",
        "error",
      );
      expect(trace).toMatchObject({
        distinctId: "user-1",
        event: "$ai_trace",
        groups: { organization: "org-1", team: "team-1" },
        properties: {
          $ai_trace_id: "run-1",
          $ai_session_id: "post-1",
          $ai_span_name: "decision_run",
          $ai_output_state: { status: "failed", failure_code: "pipeline-version-mismatch" },
          $ai_error: { tag: "pipeline-version-mismatch" },
          outcome: "failed",
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("allows a stale run that already persisted its published decision", () => {
    const run = makeRun({ pipelineVersion: "stale", status: "publishing" });
    const { layer, updateMany } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun({ decisionRunId: run.id });

      expect(Option.getOrThrow(loaded)).toEqual(run);
      expect(updateMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it("reuses only checkpoints written by the current stage version", () => {
    expect(
      isCurrentDecisionCheckpoint({
        checkpoint: {},
        currentVersion: "current",
        storedVersion: "current",
      }),
    ).toBe(true);
    expect(
      isCurrentDecisionCheckpoint({
        checkpoint: {},
        currentVersion: "current",
        storedVersion: "stale",
      }),
    ).toBe(false);
    expect(
      isCurrentDecisionCheckpoint({
        checkpoint: null,
        currentVersion: "current",
        storedVersion: "current",
      }),
    ).toBe(false);
  });

  it.effect("initializes private data when gathering first loads an active run", () => {
    const run = makeRun({ privateData: null });
    const { layer, upsertPrivate } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun({
        decisionRunId: run.id,
        initializePrivateData: { anchorReplyId: "reply-1" },
      });

      expect(Option.getOrThrow(loaded).privateData.pipelineVersion).toBe(DECISION_PIPELINE_VERSION);
      expect(upsertPrivate).toHaveBeenCalledWith({
        where: { runId: run.id },
        create: {
          runId: run.id,
          anchorReplyId: "reply-1",
          pipelineVersion: DECISION_PIPELINE_VERSION,
        },
        update: {},
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("does not initialize private data for a terminal run", () => {
    const run = makeRun({ privateData: null, status: "failed" });
    const { layer, upsertPrivate } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun({
        decisionRunId: run.id,
        initializePrivateData: { anchorReplyId: "reply-1" },
      });

      expect(Option.isNone(loaded)).toBe(true);
      expect(upsertPrivate).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
