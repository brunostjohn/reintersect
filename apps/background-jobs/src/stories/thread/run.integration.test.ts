import type { StoryGate } from "@reintersect/effect/schema";
import type { OpenRouterRequest } from "#stories/task/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer, TestClock } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { STORY_EMBEDDING_DEFAULT_MODEL } from "#stories/config";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import {
  StoryEmbeddingsTestLayer,
  StorySchedulingTestLayer,
  scheduledStoryJobs,
} from "#stories/jobs/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  openRouterError,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { conversationUnitKey, STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { STORY_THREAD_PROMPT_VERSION, STORY_THREAD_TITLE_PROMPT_VERSION } from "./contract.ts";
import { findStoryThread } from "./run.ts";

const NOW = Date.UTC(2026, 9, 28, 9);

const RECENT = new Date(NOW - Duration.toMillis(Duration.days(2)));

const PROMPT = "Everything about pricing";

const PRIVATE_TITLE = "Layoff planning";

const NOTHING = { empty: true, unitIds: [], reason: "Nothing fits" };

const NAMED = { title: "Pricing", emoji: "💸" };

const TEST_TIMEOUT = { timeout: 60_000 };

const AnalyticsQuiet = Layer.succeed(AnalyticsService, {
  forAgent: () => ({ capture: () => Effect.void }),
} as never);

const ThreadTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
  NotificationsTestLayer,
  StoryEmbeddingsTestLayer,
  AnalyticsQuiet,
);

const promptVector = Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) =>
  index === 0 ? PROMPT.length : 1,
);

const pickAll = (count: number) => ({
  empty: false,
  unitIds: Array.makeBy(count, (index) => `u${index + 1}`),
  reason: "They are all about pricing",
});

const seedComposingStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "person",
      createdByMemberId: BRUNO_MEMBER_ID,
      title: PROMPT,
      emoji: "🧭",
      composeState: "finding",
      composePrompt: PROMPT,
      composeRequestedByMemberId: BRUNO_MEMBER_ID,
      state: { create: {} },
    },
    select: { id: true },
  });

  return story.id;
});

interface SeedUnitOptions {
  readonly teamId: string;
  readonly gate: StoryGate | null;
  readonly title: string;
}

const seedConversationUnit = Effect.fn("test.thread.seedConversationUnit")(function* ({
  teamId,
  gate,
  title,
}: SeedUnitOptions) {
  const db = yield* PrismaService;

  const postId = yield* seedConversation(teamId);

  yield* db.conversationCard.update({ where: { id: postId }, data: { titleText: title } });
  yield* db.storyUnit.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation",
      sourceKey: conversationUnitKey(postId),
      sourceId: postId,
      gateKey: gate ?? STORY_UNGATED_KEY,
      roomKey: gate ?? STORY_UNIT_WORKSPACE_ROOM,
      eligible: true,
      embedding: promptVector,
      embeddingModel: STORY_EMBEDDING_DEFAULT_MODEL,
      startedAt: RECENT,
      lastActivityAt: RECENT,
    },
  });

  return postId;
});

const sharedUnit = (title: string) =>
  seedConversationUnit({ teamId: PUBLIC_CIRCLE_ID, gate: null, title });

const privateUnit = (teamId: string, title: string) =>
  seedConversationUnit({ teamId, gate: circleStoryGate(teamId), title });

interface RunThreadOptions {
  readonly storyId: string;
  readonly reply: (request: OpenRouterRequest, index: number) => Response;
  readonly config?: ReadonlyArray<readonly [string, string]>;
}

const runThread = ({ storyId, reply, config = [] }: RunThreadOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const collab = yield* makeStoryCollabClientMemory;
    const openRouter = scriptedOpenRouter(reply);

    yield* TestClock.setTime(NOW);
    yield* findStoryThread({ storyId }).pipe(
      Effect.provide(Layer.mergeAll(log.layer, collab.layer, openRouter.layer)),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(config))),
    );

    return {
      requests: openRouter.requests,
      titleOps: Array.flatMap(yield* collab.requests, (request) =>
        request._tag === "write"
          ? Array.filter(request.request.ops, ({ _tag }) => _tag === "setTitle")
          : [],
      ),
      taskRows: yield* log.rows,
    };
  });

const storyOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUniqueOrThrow({
      where: { id: storyId },
      select: {
        composeState: true,
        composeFailure: true,
        title: true,
        emoji: true,
        audienceKind: true,
        audienceTeamId: true,
      },
    }),
  );

const notices = Effect.flatMap(NotificationsTest, ({ getScheduledNotifications }) =>
  Effect.map(getScheduledNotifications, (scheduled) =>
    Array.map(scheduled, ({ id, payload }) => ({ id, payload })),
  ),
);

const manualWrites = (storyId: string) =>
  Effect.map(scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload), (jobs) =>
    Array.filter(jobs, ({ payload }) => payload.storyId === storyId && payload.reason === "manual"),
  );

const titleOrPick = (index: number) =>
  index === 0 ? openRouterAnswer(pickAll(3), 0.02) : openRouterAnswer(NAMED, 0.01);

describe("find-story-thread", () => {
  it.effect(
    "attaches every readable pick but titles the workspace story from shared picks only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* sharedUnit("Pricing page rebuild");
        yield* sharedUnit("Plan tiers");
        yield* privateUnit(PRIVATE_CIRCLE_ID, PRIVATE_TITLE);

        const { requests, titleOps, taskRows } = yield* runThread({
          storyId,
          reply: (_, index) => titleOrPick(index),
        });
        const [pick, title] = Array.map(requests, (request) => JSON.stringify(request.messages));
        const sources = yield* db.storySource.findMany({
          where: { storyId, kind: "conversation" },
          select: { assignedRule: true },
        });

        expect(requests).toHaveLength(2);
        expect(pick).toContain(PRIVATE_TITLE);
        expect(title).toContain("Pricing page rebuild");
        expect(title).toContain("Plan tiers");
        expect(title).not.toContain(PRIVATE_TITLE);
        expect(Array.map(taskRows, ({ promptVersion }) => promptVersion)).toStrictEqual([
          STORY_THREAD_PROMPT_VERSION,
          STORY_THREAD_TITLE_PROMPT_VERSION,
        ]);
        expect(Array.map(sources, ({ assignedRule }) => assignedRule)).toStrictEqual([
          "requested",
          "requested",
          "requested",
        ]);
        expect(yield* storyOf(storyId)).toStrictEqual({
          composeState: "writing",
          composeFailure: null,
          title: NAMED.title,
          emoji: NAMED.emoji,
          audienceKind: "workspace",
          audienceTeamId: null,
        });
        expect(titleOps).toMatchObject([{ _tag: "setTitle", title: NAMED.title }]);
        expect(yield* manualWrites(storyId)).toMatchObject([
          { payload: { storyId, reason: "manual", urgency: "urgent" } },
        ]);
        expect(yield* notices).toStrictEqual([]);
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "moves a story whose picks all live in one private circle into it, then titles it from them",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* privateUnit(PRIVATE_CIRCLE_ID, PRIVATE_TITLE);
        yield* privateUnit(PRIVATE_CIRCLE_ID, "Severance terms");

        const { requests } = yield* runThread({
          storyId,
          reply: (_, index) =>
            index === 0 ? openRouterAnswer(pickAll(2), 0.02) : openRouterAnswer(NAMED, 0.01),
        });

        expect(requests).toHaveLength(2);
        expect(JSON.stringify(requests[1]?.messages)).toContain(PRIVATE_TITLE);
        expect(yield* storyOf(storyId)).toMatchObject({
          composeState: "writing",
          title: NAMED.title,
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
        });
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps the prompt's working title on a workspace story whose picks are private in several places",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* privateUnit(PRIVATE_CIRCLE_ID, PRIVATE_TITLE);
        yield* privateUnit(SOLO_CIRCLE_ID, "Salary bands");

        const { requests, titleOps } = yield* runThread({
          storyId,
          reply: (_, index) =>
            index === 0 ? openRouterAnswer(pickAll(2), 0.02) : openRouterAnswer(NAMED, 0.01),
        });

        expect(requests).toHaveLength(1);
        expect(titleOps).toStrictEqual([]);
        expect(yield* storyOf(storyId)).toStrictEqual({
          composeState: "writing",
          composeFailure: null,
          title: PROMPT,
          emoji: "🧭",
          audienceKind: "workspace",
          audienceTeamId: null,
        });
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "settles as empty without calling the judge when nothing readable matches",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedComposingStory;

        yield* privateUnit(FABIA_TEAM_ID, PRIVATE_TITLE);

        const { requests } = yield* runThread({
          storyId,
          reply: () => openRouterAnswer(pickAll(1), 0.02),
        });

        expect(requests).toStrictEqual([]);
        expect(yield* storyOf(storyId)).toMatchObject({
          composeState: "empty",
          composeFailure: "no_match",
          title: PROMPT,
        });
        expect(yield* notices).toStrictEqual([
          {
            id: "story-thread-empty",
            payload: { storyId, memberId: BRUNO_MEMBER_ID, notifiedAt: expect.any(Number) },
          },
        ]);
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "asks the judge to repair unknown picks and settles as empty when it finds too few",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* sharedUnit("Pricing page rebuild");
        yield* sharedUnit("Plan tiers");

        const { requests, taskRows } = yield* runThread({
          storyId,
          reply: (_, index) =>
            index === 0
              ? openRouterAnswer({ ...pickAll(1), unitIds: ["u1", "u9"] }, 0.02)
              : openRouterAnswer(NOTHING, 0.02),
        });

        expect(requests).toHaveLength(2);
        expect(Array.map(taskRows, ({ task, outcome }) => ({ task, outcome }))).toStrictEqual([
          { task: "theme", outcome: "problems" },
          { task: "theme", outcome: "accepted" },
        ]);
        expect(yield* storyOf(storyId)).toMatchObject({
          composeState: "empty",
          composeFailure: "no_match",
        });
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails the story as model_failed when the judge is rejected",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* sharedUnit("Pricing page rebuild");
        yield* sharedUnit("Plan tiers");
        yield* runThread({ storyId, reply: () => openRouterError(400) });

        expect(yield* storyOf(storyId)).toMatchObject({
          composeState: "failed",
          composeFailure: "model_failed",
        });
        expect(yield* notices).toStrictEqual([
          {
            id: "story-thread-failed",
            payload: { storyId, memberId: BRUNO_MEMBER_ID, notifiedAt: expect.any(Number) },
          },
        ]);
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "fails the story as stories_off when the kill switch is off",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const storyId = yield* seedComposingStory;

        yield* sharedUnit("Pricing page rebuild");
        yield* sharedUnit("Plan tiers");

        const { requests } = yield* runThread({
          storyId,
          reply: (_, index) => titleOrPick(index),
          config: [["STORIES_JOBS", "false"]],
        });

        expect(requests).toStrictEqual([]);
        expect(yield* storyOf(storyId)).toMatchObject({
          composeState: "failed",
          composeFailure: "stories_off",
        });
        expect(yield* notices).toStrictEqual([
          {
            id: "story-thread-failed",
            payload: { storyId, memberId: BRUNO_MEMBER_ID, notifiedAt: expect.any(Number) },
          },
        ]);
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "does nothing for a story that isn't finding any more",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const storyId = yield* seedComposingStory;

        yield* db.story.update({ where: { id: storyId }, data: { dismissedAt: new Date(NOW) } });

        const { requests } = yield* runThread({
          storyId,
          reply: (_, index) => titleOrPick(index),
        });

        expect(requests).toStrictEqual([]);
        expect(yield* storyOf(storyId)).toMatchObject({ composeState: "finding" });
        expect(yield* notices).toStrictEqual([]);
      }).pipe(Effect.provide(ThreadTestLayer)),
    TEST_TIMEOUT,
  );
});
