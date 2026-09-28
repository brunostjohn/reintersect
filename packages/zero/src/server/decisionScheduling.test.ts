import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, testPostId } from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer } from "#__test__/index";
import { failUnscheduledDecisionRun } from "./decisionScheduling";

interface SeedRunOptions {
  readonly status: "queued" | "gathering";
  readonly latest: boolean;
}

const seedRun = Effect.fn("test.seedDecisionRun")(function* ({ status, latest }: SeedRunOptions) {
  const db = yield* PrismaService;

  const postId = testPostId(0);
  const runId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({ data: { id: runId, postId, status } });
  yield* Effect.when(
    db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { latestDecisionRunId: runId },
    }),
    () => latest,
  );

  return runId;
});

const readRun = (runId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
      where: { id: runId },
      select: { status: true, failureReason: true, completedAt: true },
    });
  });

describe("[zero.server] failUnscheduledDecisionRun", () => {
  it.effect(
    "fails the post's latest queued run with a retry message",
    () =>
      Effect.gen(function* () {
        const runId = yield* seedRun({ status: "queued", latest: true });

        yield* failUnscheduledDecisionRun(runId);

        expect(yield* readRun(runId)).toStrictEqual({
          status: "failed",
          failureReason: "We couldn't start this decision. Try again in a moment.",
          completedAt: new Date(0),
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "supersedes a queued run that is no longer the post's latest",
    () =>
      Effect.gen(function* () {
        const runId = yield* seedRun({ status: "queued", latest: false });

        yield* failUnscheduledDecisionRun(runId);

        expect(yield* readRun(runId)).toStrictEqual({
          status: "superseded",
          failureReason: null,
          completedAt: new Date(0),
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves a run that already left the queue untouched",
    () =>
      Effect.gen(function* () {
        const runId = yield* seedRun({ status: "gathering", latest: true });

        yield* failUnscheduledDecisionRun(runId);

        expect(yield* readRun(runId)).toStrictEqual({
          status: "gathering",
          failureReason: null,
          completedAt: null,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
