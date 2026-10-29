import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
} from "@reintersect/zero/mutations";
import { Effect, Exit, Layer, Option } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  seedStory,
  validParagraphContent,
} from "#__test__/index";
import { decisionServerMutators } from "#mutations/server/decision";
import {
  evidenceKeys,
  FailingStorySchedulerLive,
  purgedEvidence,
} from "#mutations/server/stories/testFixtures";

const austinCtx = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

describe("[zero.server] decision.decide", () => {
  it.effect(
    "creates a queued run and schedules its gathering stage",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const decisionRunId = createId();
        const resultDecisionId = createId();

        const mutatorResult = yield* runMutator(decisionServerMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId,
            anchorReplyId: null,
            resolutionNote: validParagraphContent,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(post.latestDecisionRunId).toBe(decisionRunId);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "decision_requested",
              properties: expect.objectContaining({
                decision_run_id: decisionRunId,
                post_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              }),
            }),
          ]),
        );

        expect(
          yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
            where: { id: decisionRunId },
          }),
        ).toMatchObject({ resultDecisionId, resolutionNote: validParagraphContent });

        const privateData = yield* db.teamMessageBoardPostDecisionRunPrivate.findUnique({
          where: { runId: decisionRunId },
        });

        expect(privateData).toBeNull();

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "gather-post-decision");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.payload).toEqual({ decisionRunId, anchorReplyId: null });
        expect(generationJobs[0]?.idempotencyKey).toBe(`${decisionRunId}-gather`);
        expect(generationJobs[0]?.options).toEqual(
          expect.objectContaining({
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "passes the anchor reply to gathering",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const anchorId = createId();
        const decisionRunId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: anchorId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(decisionServerMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
            anchorReplyId: anchorId,
            resolutionNote: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "gather-post-decision");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.payload).toEqual({
          decisionRunId,
          anchorReplyId: anchorId,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a resolution note that is not a valid comments document",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const decisionRunId = createId();

        const mutatorResult = yield* runMutator(decisionServerMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: {
              type: "doc",
              content: [{ type: "not-a-comments-node" }],
            },
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(mutatorResult)).toBe(true);
        expect(
          yield* db.teamMessageBoardPostDecisionRun.findUnique({ where: { id: decisionRunId } }),
        ).toBeNull();
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a cross-post anchor and schedules nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const foreignAnchorId = createId();
        const decisionRunId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: foreignAnchorId,
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            content: validParagraphContent,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const mutatorResult = yield* runMutator(decisionServerMutators.decide, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            decisionRunId,
            resultDecisionId: createId(),
            anchorReplyId: foreignAnchorId,
            resolutionNote: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new DecisionAnchorReplyNotFoundError({
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              anchorReplyId: foreignAnchorId,
            }),
          ),
        );

        const jobs = yield* bgJobs.getScheduledJobs;
        expect(jobs.filter((job) => job.jobId === "gather-post-decision")).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a member without access to the post's circle and schedules nothing",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const mutatorResult = yield* runMutator(decisionServerMutators.decide, {
          args: {
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            decisionRunId: createId(),
            resultDecisionId: createId(),
            anchorReplyId: null,
            resolutionNote: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new DecisionPostNotFoundError({ postId: FABIA_ONLY_MENTION_VISUAL_POST_ID })),
        );

        const jobs = yield* bgJobs.getScheduledJobs;
        expect(jobs.filter((job) => job.jobId === "gather-post-decision")).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] decision.remove", () => {
  it.effect(
    "clears the decision and schedules notification and search cleanup",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const decisionId = createId();
        const runId = createId();

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            requestedByMemberId: AUSTIN_MEMBER_ID,
            status: "published",
          },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            sourceRunId: runId,
            titleText: "Launch with the revised plan",
            document: validParagraphContent,
            summaryText: "The team agreed to launch with the revised plan.",
            resolvedById: AUSTIN_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
        });

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });
        expect(post).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });

        const jobs = yield* bgJobs.getScheduledJobs;
        expect(jobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "remove-post-decision-notifications",
              payload: { decisionId },
              idempotencyKey: `${decisionId}:remove-decision-notifications`,
            }),
            expect.objectContaining({
              jobId: "sync-post-to-meilisearch",
              payload: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            }),
            expect.objectContaining({
              jobId: "sync-post-decision-to-meilisearch",
              payload: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "revalidates the decision's public link read before removal and leaves the post's link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const decisionId = createId();
        const runId = createId();
        const decisionToken = createId();
        const link = {
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          title: "Launch with the revised plan",
          snapshotAt: new Date(),
          createdById: AUSTIN_MEMBER_ID,
        };

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            requestedByMemberId: AUSTIN_MEMBER_ID,
            status: "published",
          },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            sourceRunId: runId,
            titleText: "Launch with the revised plan",
            document: validParagraphContent,
            summaryText: "The team agreed to launch with the revised plan.",
            resolvedById: AUSTIN_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
        });
        yield* db.publicLink.createMany({
          data: [
            { ...link, kind: "decision", token: decisionToken },
            { ...link, kind: "post", token: createId() },
          ],
        });

        yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        });

        const revalidations = (yield* bgJobs.getScheduledJobs).flatMap((job) =>
          job.jobId === "revalidate-public-links" ? job.payload.links : [],
        );
        const remaining = yield* db.publicLink.findMany({
          where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(revalidations.map(({ kind, token }) => ({ kind, token }))).toStrictEqual([
          { kind: "decision", token: decisionToken },
        ]);
        expect(remaining.map(({ kind }) => kind)).toStrictEqual(["post"]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules notification cleanup when the decision publishes during cancellation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const decisionId = createId();
        const runId = createId();

        yield* db.teamMessageBoardPostDecisionRun.create({
          data: {
            id: runId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            requestedByMemberId: AUSTIN_MEMBER_ID,
            status: "publishing",
          },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            sourceRunId: runId,
            titleText: "Launch with the revised plan",
            document: validParagraphContent,
            summaryText: "The team agreed to launch with the revised plan.",
            resolvedById: AUSTIN_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
        });

        yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        });

        expect(yield* bgJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "remove-post-decision-notifications",
            payload: { decisionId },
            idempotencyKey: `${decisionId}:remove-decision-notifications`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an inaccessible post and schedules no cleanup",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            expectedDecisionId: null,
            expectedDecisionRunId: null,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(new DecisionPostNotFoundError({ postId: FABIA_ONLY_MENTION_VISUAL_POST_ID })),
        );
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a newer decision run current and schedules no cleanup",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const decisionId = createId();
        const decisionRunId = createId();
        const newerRunId = createId();

        yield* db.teamMessageBoardPostDecisionRun.createMany({
          data: [
            {
              id: decisionRunId,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              requestedByMemberId: AUSTIN_MEMBER_ID,
              status: "published",
            },
            {
              id: newerRunId,
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              requestedByMemberId: AUSTIN_MEMBER_ID,
              status: "queued",
            },
          ],
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            sourceRunId: decisionRunId,
            titleText: "Launch with the revised plan",
            document: validParagraphContent,
            summaryText: "The team agreed to launch with the revised plan.",
            resolvedById: AUSTIN_MEMBER_ID,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          data: { currentDecisionId: decisionId, latestDecisionRunId: newerRunId },
        });

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: decisionRunId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new DecisionRemovalTargetChangedError({ postId: ALL_HANDS_LAUNCH_RETRO_POST_ID }),
          ),
        );
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          }),
        ).toMatchObject({ currentDecisionId: decisionId, latestDecisionRunId: newerRunId });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const seedCurrentDecision = Effect.gen(function* () {
  const db = yield* PrismaService;

  const decisionId = createId();
  const runId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: {
      id: runId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      requestedByMemberId: AUSTIN_MEMBER_ID,
      status: "published",
    },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      sourceRunId: runId,
      titleText: "Launch with the revised plan",
      document: validParagraphContent,
      summaryText: "The team agreed to launch with the revised plan.",
      resolvedById: AUSTIN_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
    data: { currentDecisionId: decisionId, latestDecisionRunId: runId },
  });

  return { decisionId, runId };
});

describe("[zero.server] decision.remove story evidence purge", () => {
  it.effect(
    "queues a purge for the removed decision after the removal commits",
    Effect.fn(
      function* () {
        const { decisionId, runId } = yield* seedCurrentDecision;

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
        expect(yield* purgedEvidence).toStrictEqual(evidenceKeys([["decision", decisionId]]));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "retires the story rows the removed decision was derived into, leaving people's own picks",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { decisionId, runId } = yield* seedCurrentDecision;
        const derivedStory = yield* seedStory();
        const pickedStory = yield* seedStory();
        const decisionRow = (storyId: string, assignedRule: "derived" | "person") =>
          db.storySource.create({
            data: {
              storyId,
              organizationId: REINTERSECT_ORG_ID,
              kind: "decision",
              sourceKey: `decision:${decisionId}`,
              decisionId,
              assignedBy: assignedRule === "derived" ? "machine" : "person",
              assignedRule,
              state: "active",
              occurredAt: new Date(),
              lastActivityAt: new Date(),
            },
            select: { id: true },
          });
        const derived = yield* decisionRow(derivedStory.id, "derived");
        const picked = yield* decisionRow(pickedStory.id, "person");

        yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        });

        const states = yield* db.storySource.findMany({
          where: { id: { in: [derived.id, picked.id] } },
          select: { id: true, state: true },
        });

        expect(states).toEqual(
          expect.arrayContaining([
            { id: derived.id, state: "gone" },
            { id: picked.id, state: "active" },
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing when the decision changed before the removal",
    Effect.fn(
      function* () {
        const { runId } = yield* seedCurrentDecision;

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: createId(),
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new DecisionRemovalTargetChangedError({ postId: ALL_HANDS_LAUNCH_RETRO_POST_ID }),
          ),
        );
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "still removes the decision when the purge can't be scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { decisionId, runId } = yield* seedCurrentDecision;

        const mutatorResult = yield* runMutator(decisionServerMutators.remove, {
          args: {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            expectedDecisionId: decisionId,
            expectedDecisionRunId: runId,
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID },
          }),
        ).toMatchObject({ currentDecisionId: null, latestDecisionRunId: null });
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          Layer.fresh(FailingStorySchedulerLive),
        ),
      ),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
