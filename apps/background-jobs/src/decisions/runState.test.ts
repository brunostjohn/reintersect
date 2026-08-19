import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DECISION_PIPELINE_VERSION } from "@reintersect/decisions";
import { Effect, Layer, Option } from "effect";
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
  status?: "gathering" | "publishing";
}

const makeRun = ({
  pipelineVersion = DECISION_PIPELINE_VERSION,
  status = "gathering",
}: DecisionRunOverrides = {}) => ({
  id: "run-1",
  postId: "post-1",
  status,
  post: { latestDecisionRunId: "run-1" },
  privateData: {
    composition: null,
    conversation: null,
    extraction: null,
    pipelineVersion,
  },
});

const makePrismaLayer = (run: ReturnType<typeof makeRun>) => {
  const updateMany = vi.fn((_input: unknown) => Effect.succeed({ count: 1 }));
  const updatePrivate = vi.fn((_input: unknown) => Effect.succeed(run.privateData));
  const layer = Layer.succeed(PrismaService, {
    teamMessageBoardPostDecisionRun: {
      findUniqueOrThrow: vi.fn(() => Effect.succeed(run)),
      updateMany,
    },
    teamMessageBoardPostDecisionRunPrivate: { update: updatePrivate },
  } as never);

  return { layer, updateMany, updatePrivate };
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
      const loaded = yield* loadActiveDecisionRun(run.id);

      expect(Option.getOrThrow(loaded)).toEqual(run);
      expect(updateMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails a stale run before decoding its checkpoints", () => {
    const run = makeRun({ pipelineVersion: "stale" });
    const { layer, updateMany, updatePrivate } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun(run.id);

      expect(Option.isNone(loaded)).toBe(true);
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
    }).pipe(Effect.provide(layer));
  });

  it.effect("allows a stale run that already persisted its published decision", () => {
    const run = makeRun({ pipelineVersion: "stale", status: "publishing" });
    const { layer, updateMany } = makePrismaLayer(run);

    return Effect.gen(function* () {
      const loaded = yield* loadActiveDecisionRun(run.id);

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
});
