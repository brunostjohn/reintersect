import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { Notifications } from "#exports/services/notifications";
import { SearchSyncScheduler } from "#services/searchSync";
import { ComposePostDecision } from "./composePostDecision";

const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);

describe("ComposePostDecision", () => {
  it.effect("resumes publishing without decoding stale generation checkpoints", () => {
    const notify = vi.fn(() => Effect.void);
    const schedulePostSync = vi.fn(() => Effect.void);
    const schedulePostDecisionSync = vi.fn(() => Effect.void);
    const updateMany = vi.fn((_input: unknown) => Effect.succeed({ count: 1 }));
    const updatePrivate = vi.fn((_input: unknown) => Effect.succeed({}));
    const findDecision = vi.fn(() => Effect.succeed({ id: "decision-1" }));
    const findRun = vi.fn(() =>
      Effect.succeed({
        id: "run-1",
        status: "publishing" as const,
        postId: "post-1",
        requestedByMemberId: "member-1",
        post: { latestDecisionRunId: "run-1" },
        privateData: {
          conversation: "stale",
          extraction: "stale",
          composition: "stale",
          pipelineVersion: "stale",
        },
      }),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        teamMessageBoardPostDecision: { findUniqueOrThrow: findDecision },
        teamMessageBoardPostDecisionRun: {
          findUniqueOrThrow: findRun,
          updateMany,
        },
        teamMessageBoardPostDecisionRunPrivate: { update: updatePrivate },
      } as never),
      Layer.succeed(Notifications, notify as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync,
        schedulePostDecisionSync,
      }),
      OpenRouterStub,
    );

    return Effect.gen(function* () {
      yield* ComposePostDecision.run({ decisionRunId: "run-1" }, Option.none());

      expect(findDecision).toHaveBeenCalledWith({
        where: { sourceRunId: "run-1" },
        select: { id: true },
      });
      expect(notify).toHaveBeenCalledWith("post-decided", {
        payload: { postId: "post-1", decisionId: "decision-1" },
        actorId: "member-1",
        idempotencyKey: "decision-1",
      });
      expect(schedulePostSync).toHaveBeenCalledWith("post-1");
      expect(schedulePostDecisionSync).toHaveBeenCalledWith("post-1");
      expect(updateMany).toHaveBeenCalledWith({
        where: {
          id: "run-1",
          status: "publishing",
          post: { latestDecisionRunId: "run-1" },
        },
        data: {
          status: "published",
          failureReason: null,
          completedAt: expect.any(Date),
        },
      });
      expect(updatePrivate).toHaveBeenCalledWith({
        where: { runId: "run-1" },
        data: { failureCode: null },
      });
    }).pipe(Effect.provide(layer));
  });
});
