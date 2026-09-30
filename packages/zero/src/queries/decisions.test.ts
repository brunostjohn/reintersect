import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { decisionQueries } from "#queries/decisions";

interface DecisionSession {
  memberId: string;
  orgId: string;
  userId: string;
}

const brunoSession = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const austinSession = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface SeedResolvedDecisionOptions {
  createdAt?: Date;
  postId: string;
  resolvedById: string;
}

const seedResolvedDecision = Effect.fn("test.seedResolvedDecision")(function* ({
  postId,
  resolvedById,
  createdAt,
}: SeedResolvedDecisionOptions) {
  const db = yield* PrismaService;
  const runId = createId();
  const decisionId = createId();
  const createdAtData = createdAt === undefined ? {} : { createdAt };

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: runId, postId, resultDecisionId: decisionId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: runId,
      titleText: `Decision ${decisionId}`,
      document: validParagraphContent,
      summaryText: `Decision ${decisionId}`,
      resolvedById,
      ...createdAtData,
    },
  });

  return decisionId;
});

const resolvedByMeDecisions = (ctx: DecisionSession, limit: number) =>
  runZQL(decisionQueries.resolvedByMe.fn({ args: { limit }, ctx }));

const anyVisibleDecisions = (ctx: DecisionSession, limit: number) =>
  runZQL(decisionQueries.anyVisible.fn({ args: { limit }, ctx }));

const nextForPostDecision = (ctx: DecisionSession, postId: string, createdAfter: number) =>
  runZQL(decisionQueries.nextForPost.fn({ args: { createdAfter, postId }, ctx }));

describe("decisions.byId", () => {
  it.effect(
    "returns the requested historical version after replacement and removal",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const originalId = yield* seedResolvedDecision({ postId, resolvedById: AUSTIN_MEMBER_ID });
        const replacementId = yield* seedResolvedDecision({
          postId,
          resolvedById: BRUNO_MEMBER_ID,
        });
        yield* db.teamMessageBoardPostDecisionRun.update({
          where: { resultDecisionId: originalId },
          data: { commentCountAtResolve: 15, resolutionNote: validParagraphContent },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { currentDecisionId: replacementId },
        });

        const original = yield* runZQL(
          decisionQueries.byId.fn({ args: { decisionId: originalId, postId }, ctx: brunoSession }),
        );
        expect(original?.id).toBe(originalId);
        expect(original?.resolvedBy?.id).toBe(AUSTIN_MEMBER_ID);
        expect(original?.document).toEqual(validParagraphContent);
        expect(original?.sourceRun?.commentCountAtResolve).toBe(15);
        expect(original?.sourceRun?.resolutionNote).toEqual(validParagraphContent);
        expect(original?.post?.team?.id).toBeDefined();
        expect(original?.post?.currentDecision?.id).toBe(replacementId);
        expect(original?.post?.currentDecision?.resolvedBy?.user?.id).toBe(BRUNO_USER_ID);

        const current = yield* runZQL(
          decisionQueries.currentForPost.fn({ args: { postId }, ctx: brunoSession }),
        );
        const summary = yield* runZQL(
          decisionQueries.summaryForPost.fn({ args: { postId }, ctx: brunoSession }),
        );
        const run = yield* runZQL(
          decisionQueries.runById.fn({
            args: { runId: original?.sourceRunId ?? "" },
            ctx: brunoSession,
          }),
        );

        expect(current?.id).toBe(replacementId);
        expect(summary?.currentDecision?.id).toBe(replacementId);
        expect(summary?.currentDecision?.resolvedBy?.user?.id).toBe(BRUNO_USER_ID);
        expect(summary).not.toHaveProperty("reactions");
        expect(summary?.currentDecision).not.toHaveProperty("participants");
        expect(run?.decision?.id).toBe(originalId);
        expect(run?.decision?.post?.currentDecisionId).toBe(replacementId);

        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { currentDecisionId: null },
        });
        const retained = yield* runZQL(
          decisionQueries.byId.fn({ args: { decisionId: originalId, postId }, ctx: brunoSession }),
        );
        expect(retained?.id).toBe(originalId);
        const removedCurrent = yield* runZQL(
          decisionQueries.currentForPost.fn({ args: { postId }, ctx: brunoSession }),
        );
        expect(removedCurrent).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects a mismatched post, inaccessible circle, and foreign workspace",
    () =>
      Effect.gen(function* () {
        const visibleId = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: AUSTIN_MEMBER_ID,
        });
        const hiddenId = yield* seedResolvedDecision({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          resolvedById: AUSTIN_MEMBER_ID,
        });
        const mismatched = yield* runZQL(
          decisionQueries.byId.fn({
            args: { decisionId: visibleId, postId: testPostId(1) },
            ctx: brunoSession,
          }),
        );
        const hidden = yield* runZQL(
          decisionQueries.byId.fn({
            args: { decisionId: hiddenId, postId: FABIA_ONLY_MENTION_VISUAL_POST_ID },
            ctx: brunoSession,
          }),
        );
        const foreign = yield* runZQL(
          decisionQueries.byId.fn({
            args: { decisionId: visibleId, postId: testPostId(0) },
            ctx: { ...brunoSession, orgId: "another-workspace" },
          }),
        );

        expect(mismatched).toBeUndefined();
        expect(hidden).toBeUndefined();
        expect(foreign).toBeUndefined();
        for (const ctx of [brunoSession, { ...brunoSession, orgId: "another-workspace" }]) {
          const hiddenSummary = yield* runZQL(
            decisionQueries.summaryForPost.fn({
              args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID },
              ctx,
            }),
          );
          const hiddenCurrent = yield* runZQL(
            decisionQueries.currentForPost.fn({
              args: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID },
              ctx,
            }),
          );
          expect(hiddenSummary).toBeUndefined();
          expect(hiddenCurrent).toBeUndefined();
        }
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("decisions.nextForPost", () => {
  it.effect(
    "returns the immediate next decision rather than the latest decision",
    () =>
      Effect.gen(function* () {
        const postId = testPostId(0);
        const firstCreatedAt = new Date("2200-01-01T00:00:00.000Z");
        const nextCreatedAt = new Date("2200-01-01T00:00:01.000Z");
        const latestCreatedAt = new Date("2200-01-01T00:00:02.000Z");
        const firstId = yield* seedResolvedDecision({
          createdAt: firstCreatedAt,
          postId,
          resolvedById: AUSTIN_MEMBER_ID,
        });
        const nextId = yield* seedResolvedDecision({
          createdAt: nextCreatedAt,
          postId,
          resolvedById: AUSTIN_MEMBER_ID,
        });
        const latestId = yield* seedResolvedDecision({
          createdAt: latestCreatedAt,
          postId,
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const next = yield* nextForPostDecision(brunoSession, postId, firstCreatedAt.getTime());

        expect(next?.id).toBe(nextId);
        expect(next?.id).not.toBe(latestId);
        expect(next?.id).not.toBe(firstId);
        expect(next?.createdAt).toBe(nextCreatedAt.getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns no decision after the retained history",
    () =>
      Effect.gen(function* () {
        const postId = testPostId(0);
        const createdAt = new Date("2200-01-01T00:00:00.000Z");
        yield* seedResolvedDecision({
          createdAt,
          postId,
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const next = yield* nextForPostDecision(brunoSession, postId, createdAt.getTime());

        expect(next).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes decisions from inaccessible circles and workspaces",
    () =>
      Effect.gen(function* () {
        const hiddenPostId = FABIA_ONLY_MENTION_VISUAL_POST_ID;
        const visiblePostId = testPostId(0);
        const createdAt = new Date("2200-01-01T00:00:00.000Z");
        yield* seedResolvedDecision({
          createdAt,
          postId: hiddenPostId,
          resolvedById: AUSTIN_MEMBER_ID,
        });
        yield* seedResolvedDecision({
          createdAt,
          postId: visiblePostId,
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const hidden = yield* nextForPostDecision(brunoSession, hiddenPostId, 0);
        const foreign = yield* nextForPostDecision(
          { ...brunoSession, orgId: "another-workspace" },
          visiblePostId,
          0,
        );

        expect(hidden).toBeUndefined();
        expect(foreign).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("decisions.resolvedByMe", () => {
  it.effect(
    "returns a decision the member resolved in a circle they can access",
    () =>
      Effect.gen(function* () {
        const decisionId = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: BRUNO_MEMBER_ID,
        });

        const rows = yield* resolvedByMeDecisions(brunoSession, 5);

        expect(rows.map(({ id }) => id)).toStrictEqual([decisionId]);
        expect(rows.every((row) => row.resolvedById === BRUNO_MEMBER_ID)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes a decision another member resolved",
    () =>
      Effect.gen(function* () {
        const mine = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: BRUNO_MEMBER_ID,
        });
        const theirs = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const brunoRows = yield* resolvedByMeDecisions(brunoSession, 5);
        const austinRows = yield* resolvedByMeDecisions(austinSession, 5);

        expect(brunoRows.map(({ id }) => id)).toStrictEqual([mine]);
        expect(brunoRows.map(({ id }) => id)).not.toContain(theirs);
        expect(austinRows.map(({ id }) => id)).toStrictEqual([theirs]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes a decision on a post in a circle the member cannot access",
    () =>
      Effect.gen(function* () {
        const hidden = yield* seedResolvedDecision({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          resolvedById: BRUNO_MEMBER_ID,
        });
        const visible = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: BRUNO_MEMBER_ID,
        });

        const rows = yield* resolvedByMeDecisions(brunoSession, 5);

        expect(rows.map(({ id }) => id)).toStrictEqual([visible]);
        expect(rows.map(({ id }) => id)).not.toContain(hidden);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("decisions.anyVisible", () => {
  it.effect(
    "returns a decision another member resolved in a circle the caller can access",
    () =>
      Effect.gen(function* () {
        const theirs = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const rows = yield* anyVisibleDecisions(brunoSession, 5);

        expect(rows.map(({ id }) => id)).toStrictEqual([theirs]);
        expect(rows.every((row) => row.resolvedById === AUSTIN_MEMBER_ID)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes a decision on a post in a circle the caller cannot access",
    () =>
      Effect.gen(function* () {
        const hidden = yield* seedResolvedDecision({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          resolvedById: AUSTIN_MEMBER_ID,
        });
        const visible = yield* seedResolvedDecision({
          postId: testPostId(0),
          resolvedById: AUSTIN_MEMBER_ID,
        });

        const rows = yield* anyVisibleDecisions(brunoSession, 5);

        expect(rows.map(({ id }) => id)).toStrictEqual([visible]);
        expect(rows.map(({ id }) => id)).not.toContain(hidden);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("decisions.runById", () => {
  const seedRun = (postId: string) =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const runId = createId();

      yield* db.teamMessageBoardPostDecisionRun.create({
        data: { id: runId, postId, requestedByMemberId: AUSTIN_MEMBER_ID },
      });

      return runId;
    });

  const runById = (ctx: DecisionSession, runId: string) =>
    runZQL(decisionQueries.runById.fn({ args: { runId }, ctx }));

  it.effect(
    "returns the run with its requester and circle to a circle member",
    () =>
      Effect.gen(function* () {
        const postId = testPostId(0);
        const runId = yield* seedRun(postId);

        const run = yield* runById(brunoSession, runId);

        expect(run?.id).toBe(runId);
        expect(run?.postId).toBe(postId);
        expect(run?.status).toBe("queued");
        expect(run?.requestedByMember?.id).toBe(AUSTIN_MEMBER_ID);
        expect(run?.requestedByMember?.user?.id).toBe(AUSTIN_USER_ID);
        expect(run?.post?.id).toBe(postId);
        expect(run?.post?.team?.id).toBeDefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to a member outside the circle and for an unknown id",
    () =>
      Effect.gen(function* () {
        const hiddenRunId = yield* seedRun(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        const hidden = yield* runById(brunoSession, hiddenRunId);
        const unknown = yield* runById(brunoSession, createId());

        expect(hidden).toBeUndefined();
        expect(unknown).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
