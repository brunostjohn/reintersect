import type { ConversationStatusEvent } from "#circleChat/status/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { scheduleStatusEventForPosts } from "#circleChat/status/schedule";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { ApplyConversationStatusEvent } from "#jobs/applyConversationStatusEvent";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  CircleChatSchedulingLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const pullRequestRef = (number: number) => `github:pr:reintersect/app#${number}`;

interface ApplyEventOptions {
  readonly postId: string;
  readonly event: ConversationStatusEvent;
  readonly atMs: number;
}

const applyEvent = ({ postId, event, atMs }: ApplyEventOptions) =>
  ApplyConversationStatusEvent.run(
    { teamId: ALL_HANDS_TEAM_ID, postId, event, atMs },
    Option.none(),
  );

const phaseOf = Effect.fn("test.phaseOf")(function* (postId: string) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { phase: true },
  });

  return card.phase;
});

interface RunPullRequestOptions {
  readonly postId: string;
  readonly number: number;
  readonly merged: boolean;
}

const runWithPullRequest = Effect.fn("test.runWithPullRequest")(function* ({
  postId,
  number,
  merged,
}: RunPullRequestOptions) {
  const db = yield* PrismaService;

  const { orgId } = yield* db.team.findUniqueOrThrow({
    where: { id: ALL_HANDS_TEAM_ID },
    select: { orgId: true },
  });
  const run = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: orgId,
      title: "Pricing page",
      conversationType: "claudeCode",
      purpose: "execute",
      initiatedFromPostId: postId,
      codingSandbox: {
        create: {
          vercelSandboxName: `status-${postId}`,
          lastTurnAt: new Date(),
          expiresAt: new Date(Date.now() + 3_600_000),
          repositories: {
            create: {
              githubInstallationId: "installation-1",
              githubRepositoryId: "repository-1",
              owner: "Reintersect",
              name: "App",
              localPath: "/workspace/app",
              defaultBranch: "main",
              pullRequestNumber: number,
              pullRequestState: "draft",
            },
          },
        },
      },
    },
    select: { id: true },
  });

  const reference = pullRequestRef(number);

  yield* db.connectorResource.create({
    data: {
      organizationId: orgId,
      provider: "Github",
      externalRef: reference,
      url: `https://github.com/reintersect/app/pull/${number}`,
      title: "Pricing page",
      description: "",
      state: merged ? "merged" : "open",
      details: { _tag: "github", kind: "pull_request", merged },
    },
  });
  yield* db.postResource.create({
    data: {
      organizationId: orgId,
      postId,
      provider: "Github",
      externalRef: reference,
      boundBy: "post",
    },
  });

  return { runId: run.id, reference };
});

describe("apply-conversation-status-event", () => {
  it.effect(
    "moves a chat conversation to Doing once when a run starts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const postId = yield* startChatConversation("let's get the pricing page out");
        const payload = {
          teamId: ALL_HANDS_TEAM_ID,
          postId,
          event: { _tag: "Run" as const, runId: "run-1", state: "started" as const },
          atMs: Date.now() + 60_000,
        };

        yield* ApplyConversationStatusEvent.run(payload, Option.none());
        yield* ApplyConversationStatusEvent.run(payload, Option.none());

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const changes = yield* db.conversationStatusChange.findMany({
          where: { postId, toPhase: "doing" },
          select: { source: true, fromPhase: true },
        });
        const captured = yield* posthog.getCapturedEvents;

        expect(card.phase).toBe("doing");
        expect(changes).toEqual([{ source: "machine", fromPhase: "discussing" }]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_status_changed"),
        ).toMatchObject([
          {
            properties: expect.objectContaining({
              conversation_id: postId,
              from_phase: "discussing",
              to_phase: "doing",
              cause: "run_started",
            }),
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "applies nothing while structuring is shadow-only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");

        yield* ApplyConversationStatusEvent.run(
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            event: { _tag: "Run", runId: "run-1", state: "started" },
            atMs: Date.now() + 60_000,
          },
          Option.none(),
        ).pipe(
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["STRUCTURING_VISIBILITY", "shadow"]])),
          ),
        );

        expect(
          (yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } })).phase,
        ).toBe("discussing");
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reaches Decided without a published Decision",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");

        yield* ApplyConversationStatusEvent.run(
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            event: { _tag: "DecisionPublished", decisionId: "decision-1" },
            atMs: Date.now() + 60_000,
          },
          Option.none(),
        );

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(card.phase).toBe("discussing");
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, toPhase: "decided" } }),
        ).toBe(0);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules status events only for chat conversations, keyed so a reopened pull request counts again",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        const postId = yield* startChatConversation("let's get the pricing page out");

        const atMs = Date.now();
        const merged = {
          _tag: "PullRequest" as const,
          reference: "github:pr:acme/app#7",
          state: "merged" as const,
        };

        yield* scheduleStatusEventForPosts({ postIds: [postId, createId()], event: merged, atMs });
        yield* scheduleStatusEventForPosts({
          postIds: [postId],
          event: { ...merged, state: "open" },
          atMs: atMs + 1,
        });
        yield* scheduleStatusEventForPosts({ postIds: [postId], event: merged, atMs: atMs + 2 });

        const jobs = yield* scheduled.getScheduledJobs;

        expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
          `${postId}-pr-github:pr:acme/app#7-merged-${atMs}`,
          `${postId}-pr-github:pr:acme/app#7-open-${atMs + 1}`,
          `${postId}-pr-github:pr:acme/app#7-merged-${atMs + 2}`,
        ]);
        expect(jobs[0]).toMatchObject({
          jobId: "apply-conversation-status-event",
          payload: expect.objectContaining({ teamId: ALL_HANDS_TEAM_ID, postId }),
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "returns a conversation to its phase before the run when the run ships nothing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");
        const atMs = Date.now();

        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-1", state: "started" },
          atMs: atMs + 60_000,
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-1", state: "succeeded" },
          atMs: atMs + 120_000,
        });

        expect(yield* phaseOf(postId)).toBe("discussing");
        expect(
          yield* db.conversationStatusChange.findMany({
            where: { postId },
            select: { fromPhase: true, toPhase: true, cause: true },
          }),
        ).toEqual(
          expect.arrayContaining([
            { fromPhase: "discussing", toPhase: "doing", cause: "run_started" },
            { fromPhase: "doing", toPhase: "discussing", cause: "run_finished" },
          ]),
        );
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays Doing when one run finishes while another run on the conversation is still going",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");
        const atMs = Date.now();
        const { orgId } = yield* db.team.findUniqueOrThrow({
          where: { id: ALL_HANDS_TEAM_ID },
          select: { orgId: true },
        });

        yield* db.memberAgentConversation.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            organizationId: orgId,
            title: "Pricing copy",
            conversationType: "claudeCode",
            purpose: "execute",
            initiatedFromPostId: postId,
            state: { create: { ongoingStreamId: "stream-2" } },
          },
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-1", state: "started" },
          atMs: atMs + 60_000,
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-1", state: "succeeded" },
          atMs: atMs + 120_000,
        });

        expect(yield* phaseOf(postId)).toBe("doing");
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never sets Done for a run that finished without a run start",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* startChatConversation("let's get the pricing page out");
        const atMs = Date.now();

        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-1", state: "succeeded" },
          atMs: atMs + 60_000,
        });

        expect(yield* phaseOf(postId)).toBe("discussing");

        yield* applyEvent({
          postId,
          event: { _tag: "PullRequest", reference: pullRequestRef(6), state: "open" },
          atMs: atMs + 120_000,
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId: "run-2", state: "succeeded" },
          atMs: atMs + 180_000,
        });

        expect(yield* phaseOf(postId)).toBe("doing");
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, toPhase: "done" } }),
        ).toBe(0);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps Doing while the run's linked pull request is open and reaches Done when it merges",
    () =>
      Effect.gen(function* () {
        const postId = yield* startChatConversation("let's get the pricing page out");
        const { runId, reference } = yield* runWithPullRequest({
          postId,
          number: 7,
          merged: false,
        });
        const atMs = Date.now();

        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId, state: "started" },
          atMs: atMs + 60_000,
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId, state: "succeeded" },
          atMs: atMs + 120_000,
        });

        expect(yield* phaseOf(postId)).toBe("doing");

        yield* applyEvent({
          postId,
          event: { _tag: "PullRequest", reference, state: "merged" },
          atMs: atMs + 180_000,
        });

        expect(yield* phaseOf(postId)).toBe("done");
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "sets Done when the run's linked pull request already merged",
    () =>
      Effect.gen(function* () {
        const postId = yield* startChatConversation("let's get the pricing page out");
        const { runId } = yield* runWithPullRequest({ postId, number: 8, merged: true });
        const atMs = Date.now();

        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId, state: "started" },
          atMs: atMs + 60_000,
        });
        yield* applyEvent({
          postId,
          event: { _tag: "Run", runId, state: "succeeded" },
          atMs: atMs + 120_000,
        });

        expect(yield* phaseOf(postId)).toBe("done");
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
