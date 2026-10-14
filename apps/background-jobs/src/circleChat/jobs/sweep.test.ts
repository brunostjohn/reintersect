import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, TestClock } from "effect";
import { runStructuringSweep } from "./sweep.ts";
import {
  createConversation,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import { CARD_REFRESH_JOB, CARD_STATE_KEY, PLACE_JOB } from "./windows.ts";

const SWEEP_BUCKET_MS = Duration.toMillis(Duration.minutes(5));

const runSweepAfter = (wait: Duration.Duration) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(Date.now() + Duration.toMillis(wait));

    const nowMs = yield* Clock.currentTimeMillis;

    yield* runStructuringSweep;

    return `sweep-${Math.floor(nowMs / SWEEP_BUCKET_MS)}`;
  });

const payloadsOf = (jobId: string) =>
  Effect.map(
    scheduledJobs(jobId),
    Array.map(({ payload, idempotencyKey }) => ({ payload, idempotencyKey })),
  );

describe("sweep-chat-structuring", () => {
  it.effect(
    "restarts the place window of a circle whose pending message has waited over a minute",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });

        const restartKey = yield* runSweepAfter(Duration.minutes(2));
        const [job] = yield* payloadsOf(PLACE_JOB);

        expect(job?.payload).toMatchObject({ teamId: TEAM_ID, restartKey, more: 0, wait: 0 });
        expect(job?.idempotencyKey).toMatch(new RegExp(`^${TEAM_ID}-\\d+-${restartKey}$`));
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a fresh pending message to its own window",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });
        yield* runSweepAfter(Duration.seconds(20));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts the card window of a conversation that never refreshed after its last message",
    () =>
      Effect.gen(function* () {
        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });

        const restartKey = yield* runSweepAfter(Duration.minutes(10));

        expect(yield* payloadsOf(CARD_REFRESH_JOB)).toEqual([
          expect.objectContaining({
            payload: expect.objectContaining({ teamId: TEAM_ID, postId, restartKey }),
          }),
          expect.objectContaining({
            payload: expect.objectContaining({
              teamId: TEAM_ID,
              postId,
              restartKey: `${CARD_STATE_KEY}-${restartKey}`,
            }),
          }),
        ]);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the card of a conversation merged into another one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const target = yield* createConversation("Launch plan");
        const merged = yield* createConversation("Launch email");

        yield* send({ text: "who is writing the launch email?", postId: merged });
        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: target },
        });
        yield* runSweepAfter(Duration.minutes(10));

        const restarted = Array.map(yield* payloadsOf(CARD_REFRESH_JOB), ({ payload }) => payload);

        expect(restarted).toContainEqual(expect.objectContaining({ postId: target }));
        expect(restarted).not.toContainEqual(expect.objectContaining({ postId: merged }));
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves a conversation idle for five days to Quiet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });
        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true, phaseSource: true },
          }),
        ).toEqual({ phase: "quiet", phaseSource: "machine" });
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, toPhase: "quiet" } }),
        ).toBe(1);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never quiets a conversation in shadow visibility",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });
        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true },
          }),
        ).toEqual({ phase: "discussing" });
      }).pipe(
        withFlagOn,
        withConfig([["STRUCTURING_VISIBILITY", "shadow"]]),
        Effect.provide(StructuringTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts and quiets nothing in a guest circle, whose structure follows its host",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "anyone around?" });
        yield* send({ text: "who is writing the launch email?", postId });

        const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

        yield* db.teamConnectionPeer.createMany({
          data: [
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "peer",
              status: "active",
              teamId: TEAM_ID,
              displayName: "All Hands",
            },
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "host",
              status: "active",
              displayName: "Acme",
            },
          ],
        });
        yield* runSweepAfter(Duration.minutes(10));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
        expect(yield* payloadsOf(CARD_REFRESH_JOB)).toEqual([]);

        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true },
          }),
        ).toEqual({ phase: "discussing" });
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts nothing while the circle chat flag is off",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });
        yield* runSweepAfter(Duration.minutes(2));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
      }).pipe(withConfig([["IN_PLAYWRIGHT", "true"]]), Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );
});
