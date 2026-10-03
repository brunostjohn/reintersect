import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Layer } from "effect";
import { CircleAgentSchedulerLive } from "./scheduler";
import { CircleAgentScheduling } from "./scheduling";
import { CIRCLE_AGENT_THREAD_RETRY_DELAY } from "./threadLock";

describe("CircleAgentScheduling", () => {
  const TestLayer = CircleAgentSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

  it.effect("schedules the run generation keyed by its stream", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleRunGeneration({
        memberId: "member-1",
        chatId: "chat-1",
        conversationType: "claudeCode",
        modelProvider: "AnthropicClaudeCode",
        modelId: "claude-model",
        reasoningEffort: "high",
        streamId: "stream-1",
        unlockId: "unlock-1",
        assistantMessageId: "message-1",
        assistantEventId: "event-1",
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "run-generation",
          payload: {
            memberId: "member-1",
            chatId: "chat-1",
            conversationType: "claudeCode",
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-model",
            streamId: "stream-1",
            reasoningEffort: "high",
            unlockId: "unlock-1",
            assistantMessageId: "message-1",
            assistantEventId: "event-1",
            posthogSessionId: undefined,
          },
          idempotencyKey: "stream-1",
          options: {},
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules decision gathering without an anchor reply", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleDecisionGathering({ decisionRunId: "run-1" });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "gather-post-decision",
          payload: { decisionRunId: "run-1", anchorReplyId: null },
          idempotencyKey: "run-1-gather",
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules only the search sync and notifications after an agent reply", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleReplyFollowUps({
        commentId: "comment-1",
        repliesToId: "parent-1",
        mentionedMemberIds: ["member-theo"],
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-comment-to-meilisearch",
          payload: { commentId: "comment-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: { id: "comment:comment-1", ttl: 900, extend: true, replace: true },
          },
        },
        {
          jobId: "create-comment-notifications",
          payload: {
            actorId: CIRCLE_AGENT_ACTOR_ID,
            commentId: "comment-1",
            mentionedMemberIds: ["member-theo"],
            repliesToId: "parent-1",
          },
          idempotencyKey: "comment-1",
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("omits the parent from notifications for a top-level agent reply", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleReplyFollowUps({
        commentId: "comment-1",
        repliesToId: null,
        mentionedMemberIds: [],
      });
      const jobs = yield* backgroundJobs.getScheduledJobs;

      expect(Array.map(jobs, ({ jobId }) => jobId)).toEqual([
        "sync-comment-to-meilisearch",
        "create-comment-notifications",
      ]);
      expect(jobs[1]?.payload).toEqual({
        actorId: CIRCLE_AGENT_ACTOR_ID,
        commentId: "comment-1",
        mentionedMemberIds: [],
        repliesToId: undefined,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules a delayed, deduplicated post resource binding", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleBindPostResources({ postId: "post-1" });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "bind-post-resources",
          payload: { postId: "post-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 2000,
            deduplication: {
              id: "bind-post-resources:post-1",
              ttl: 2000,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules a turn that found its thread busy again under its wait key", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      const payload = {
        postId: "post-1",
        sourceReplyId: "reply-1",
        triggeredByMemberId: "member-1",
        mode: "explicit" as const,
        repliesToId: "root-1",
      };

      yield* scheduling.scheduleTurnAfterBusyThread({
        payload,
        waitKey: "circle-agent-reply-reply-1-wait-3",
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "circle-agent-turn",
          payload,
          idempotencyKey: "circle-agent-reply-reply-1-wait-3",
          options: {
            attempts: 2,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            delay: Duration.toMillis(CIRCLE_AGENT_THREAD_RETRY_DELAY),
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
