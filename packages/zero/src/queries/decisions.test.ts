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
  postId: string;
  resolvedById: string;
}

const seedResolvedDecision = Effect.fn("test.seedResolvedDecision")(function* ({
  postId,
  resolvedById,
}: SeedResolvedDecisionOptions) {
  const db = yield* PrismaService;
  const runId = createId();
  const decisionId = createId();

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
    },
  });

  return decisionId;
});

const resolvedByMeDecisions = (ctx: DecisionSession, limit: number) =>
  runZQL(decisionQueries.resolvedByMe.fn({ args: { limit }, ctx }));

const anyVisibleDecisions = (ctx: DecisionSession, limit: number) =>
  runZQL(decisionQueries.anyVisible.fn({ args: { limit }, ctx }));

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
