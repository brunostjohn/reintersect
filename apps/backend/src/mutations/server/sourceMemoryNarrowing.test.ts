import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AddJobError, BackgroundJobs } from "@reintersect/background-jobs";
import { SOURCE_MEMORY_NARROWING_JOB_OPTIONS } from "@reintersect/background-jobs/memory";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Layer, Option } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { scheduleSourceMemoryNarrowing } from "#agentMemorySync";
import { aiShareServerMutators } from "#mutations/server/ai/share";
import { storyJobs } from "#mutations/server/stories/testFixtures";
import { teamServerMutators } from "#mutations/server/team";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const narrowings = Effect.map(storyJobs("narrow-source-memories"), (jobs) =>
  jobs.map(({ payload }) => payload),
);

const createPublicCircle = Effect.gen(function* () {
  const id = createId();

  yield* runMutator(teamServerMutators.create, {
    args: {
      createdAt: Date.now(),
      id,
      teamMemberId: createId(),
      slug: `narrow-${id}`,
      name: "Launch room",
      emoji: "🚀",
      visibility: "public",
    },
    ctx: bruno,
  });

  return id;
});

const seedAgentChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, title: "Plan" },
  });

  return id;
});

const chatNarrowing = (conversationId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  source: "agentChat",
  id: conversationId,
});

const FailingBackgroundJobs = Layer.succeed(BackgroundJobs, (() =>
  Effect.fail(
    new AddJobError({ jobId: "narrow-source-memories", originalError: Option.none() }),
  )) as unknown as BackgroundJobs);

describe("[zero.server] memory narrowing triggers", () => {
  it.effect(
    "narrows a circle's memories once it goes private, and not when it goes public",
    Effect.fn(
      function* () {
        const teamId = yield* createPublicCircle;

        yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: teamId },
          ctx: bruno,
        });

        const afterPrivate = yield* narrowings;

        yield* runMutator(teamServerMutators.transitionToPublic, {
          args: { id: teamId, createdAt: Date.now() },
          ctx: bruno,
        });

        expect(afterPrivate).toStrictEqual([
          { organizationId: REINTERSECT_ORG_ID, source: "circle", id: teamId },
        ]);
        expect(yield* narrowings).toStrictEqual(afterPrivate);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "narrows an agent chat's memories when it leaves a circle, never when it joins one",
    Effect.fn(
      function* () {
        const conversationId = yield* seedAgentChat;

        yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: createId(), conversationId, teamId: FRENS_TEAM_ID },
          ctx: bruno,
        });

        const afterShare = yield* narrowings;

        yield* runMutator(aiShareServerMutators.removeCircleShare, {
          args: { conversationId, teamId: FRENS_TEAM_ID },
          ctx: bruno,
        });

        expect(afterShare).toStrictEqual([]);
        expect(yield* narrowings).toStrictEqual([chatNarrowing(conversationId)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "narrows an agent chat's memories when a member loses access or leaves",
    Effect.fn(
      function* () {
        const conversationId = yield* seedAgentChat;

        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: bruno,
        });

        const afterShare = yield* narrowings;

        yield* runMutator(aiShareServerMutators.removeMemberShare, {
          args: { conversationId, memberId: FABIA_MEMBER_ID },
          ctx: bruno,
        });
        yield* runMutator(aiShareServerMutators.addMemberShare, {
          args: { id: createId(), conversationId, memberId: FABIA_MEMBER_ID },
          ctx: bruno,
        });
        yield* runMutator(aiShareServerMutators.leaveSharedConversation, {
          args: { conversationId },
          ctx: fabia,
        });

        expect(afterShare).toStrictEqual([]);
        expect(yield* narrowings).toStrictEqual([
          chatNarrowing(conversationId),
          chatNarrowing(conversationId),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("scheduleSourceMemoryNarrowing", () => {
  it.effect("queues the narrowing with a bounded, jittered retry budget", () =>
    Effect.gen(function* () {
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduleSourceMemoryNarrowing({
        organizationId: REINTERSECT_ORG_ID,
        source: "circle",
        id: FRENS_TEAM_ID,
      });

      expect(yield* backgroundJobs.getScheduledJobs).toStrictEqual([
        expect.objectContaining({
          jobId: "narrow-source-memories",
          payload: { organizationId: REINTERSECT_ORG_ID, source: "circle", id: FRENS_TEAM_ID },
          options: SOURCE_MEMORY_NARROWING_JOB_OPTIONS,
        }),
      ]);
      expect(SOURCE_MEMORY_NARROWING_JOB_OPTIONS).toMatchObject({
        attempts: 3,
        backoff: { type: "exponential", jitter: 0.2 },
      });
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect("never fails the change that triggered it when the job can't be queued", () =>
    Effect.gen(function* () {
      const exit = yield* scheduleSourceMemoryNarrowing({
        organizationId: REINTERSECT_ORG_ID,
        source: "agentChat",
        id: "chat-1",
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.succeed(undefined));
    }).pipe(Effect.provide(FailingBackgroundJobs)),
  );
});
