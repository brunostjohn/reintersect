import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityTestLayer,
  AnalyticsTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { Notifications } from "#exports/services/notifications";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { ComposePostDecision } from "./composePostDecision";

const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);

describe("ComposePostDecision", () => {
  it.effect("resumes publishing without decoding stale generation checkpoints", () => {
    const notify = vi.fn(() => Effect.void);
    const schedulePostSync = vi.fn(() => Effect.void);
    const schedulePostDecisionSync = vi.fn(() => Effect.void);
    const scheduleDecisionMirror = vi.fn(() => Effect.void);
    const updateMany = vi.fn((_input: unknown) => Effect.succeed({ count: 1 }));
    const updatePrivate = vi.fn((_input: unknown) => Effect.succeed({}));
    const findDecision = vi.fn(() => Effect.succeed({ id: "decision-1" }));
    const findRun = vi.fn(() =>
      Effect.succeed({
        id: "run-1",
        status: "publishing" as const,
        postId: "post-1",
        createdAt: new Date(0),
        requestedByMemberId: "member-1",
        requestedByMember: { userId: "user-1", organizationId: "org-1" },
        post: { latestDecisionRunId: "run-1", teamId: "team-1" },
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
        teamMessageBoardPostDecision: {
          findUniqueOrThrow: findDecision,
          findUnique: () => Effect.succeed({ crossable: false }),
        },
        teamMessageBoardPostDecisionRun: {
          findUniqueOrThrow: findRun,
          updateMany,
        },
        teamMessageBoardPostDecisionRunPrivate: { update: updatePrivate },
        teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
      } as never),
      Layer.succeed(Notifications, notify as never),
      Layer.succeed(SearchSyncScheduler, {
        scheduleAgentConversationMessagesSync: () => Effect.void,
        scheduleAssetSync: () => Effect.void,
        scheduleCallTranscriptSync: () => Effect.void,
        scheduleLinkSync: () => Effect.void,
        schedulePostSync,
        schedulePostDecisionSync,
        scheduleMemorySync: vi.fn(() => Effect.void),
        scheduleMemoriesSync: vi.fn(() => Effect.void),
      }),
      Layer.succeed(MemoryScheduling, { ...memorySchedulingNoop, scheduleDecisionMirror }),
      OpenRouterStub,
      AiObservabilityTestLayer,
      AnalyticsTestLayer,
    );

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* ComposePostDecision.run({ decisionRunId: "run-1" }, Option.none());

      const [trace] = yield* posthog.getCapturedEvents;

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
      expect(scheduleDecisionMirror).toHaveBeenCalledWith({
        decisionId: "decision-1",
        postId: "post-1",
      });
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
      expect(trace).toMatchObject({
        distinctId: "user-1",
        event: "$ai_trace",
        groups: { organization: "org-1", team: "team-1" },
        properties: {
          $ai_trace_id: "run-1",
          $ai_session_id: "post-1",
          $ai_span_name: "decision_run",
          $ai_output_state: { status: "published", failure_code: null },
          $ai_is_error: false,
          outcome: "responded",
          feature: "decisions",
        },
      });
    }).pipe(Effect.provide(layer));
  });
});
