import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { CardRefresh } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { commentReactionClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Clock, Duration, Effect, Layer, Option, Schema, TestClock } from "effect";
import { SettledAskInputSchema } from "#circleChat/cards/log";
import { CardTaskModel } from "#circleChat/cards/model";
import { fileIntoNewConversation, sendAt } from "#circleChat/cards/testFixtures";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { cardRequestKey, releaseCardWindow, runCardRefreshJob } from "./card.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  createConversation,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import {
  CARD_REFRESH_JOB,
  CARD_WINDOW,
  cardWindowKey,
  SETTLED_WAKE_KEY,
  SETTLED_WAKE_MARGIN,
} from "./windows.ts";

const ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
    relayed: [],
  },
  line: { line: "Fabia is writing the launch email", show: true },
  title: { title: "Launch email owner" },
  settled: { proposals: [] },
};

const MINUTE = 60_000;

const model = { calls: 0 };

const testLayer = Layer.mergeAll(
  StructuringTestLayer,
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Effect.sync(() => {
          model.calls += 1;
        }).pipe(
          Effect.as<CardModelResponse<A>>({
            value: Schema.decodeUnknownOption(request.schema)(ANSWERS[request.context.task]),
            costUsd: Option.some(0.001),
          }),
        ),
    }),
  ),
);

const conversationWithWindow = Effect.gen(function* () {
  const scheduling = yield* StructuringScheduling;

  const postId = yield* createConversation("Launch plan");

  yield* send({ text: "who is writing the launch email?", postId });
  yield* send({ text: "I can take it", postId });
  yield* TestClock.setTime(Date.now() + Duration.toMillis(Duration.hours(1)));

  const nowMs = yield* Clock.currentTimeMillis;

  yield* scheduling.advanceCards({
    teamId: TEAM_ID,
    postIds: [postId],
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
    restartKey: Option.none(),
  });

  const job = yield* Effect.flatMap(scheduledJobs(CARD_REFRESH_JOB), (jobs) =>
    Effect.fromNullable(jobs[0]),
  );

  return { postId, nowMs, payload: job.payload as CardRefresh };
});

const refreshThroughWindow = Effect.fn("test.refreshThroughWindow")(function* (
  postId: string,
  atMs: number,
) {
  const scheduling = yield* StructuringScheduling;

  const openedAt = atMs - Duration.toMillis(CARD_WINDOW.quietPeriod);

  yield* TestClock.setTime(openedAt);
  yield* scheduling.advanceCards({
    teamId: TEAM_ID,
    postIds: [postId],
    activity: { id: createUlid(openedAt), occurredAt: openedAt },
    restartKey: Option.none(),
  });
  yield* TestClock.setTime(atMs);
  yield* runCardRefreshJob({ teamId: TEAM_ID, postId, deadlineAt: atMs, restartKey: null });
});

const settledAskTimes = Effect.fn("test.settledAskTimes")(function* (postId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.cardTaskLog.findMany({
    where: { postId, task: "settled", role: "primary" },
    orderBy: { createdAt: "asc" },
    select: { input: true },
  });

  return Array.map(
    rows,
    ({ input }) => Schema.decodeUnknownSync(SettledAskInputSchema)(input).ask.atMs,
  );
});

const settledWakes = Effect.map(
  scheduledJobs(CARD_REFRESH_JOB),
  Array.filter(({ payload }) => (payload as CardRefresh).restartKey === SETTLED_WAKE_KEY),
);

describe("refresh-conversation-card", () => {
  it.effect(
    "asks the model for the card tasks and logs what each call cost",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        model.calls = 0;

        const { payload } = yield* conversationWithWindow;

        yield* TestClock.adjust(Duration.seconds(15));
        yield* runCardRefreshJob(payload);

        const rows = yield* db.cardTaskLog.findMany({
          where: { requestKey: cardRequestKey(payload), role: "primary" },
          select: { task: true, outcome: true, costUsd: true },
        });

        expect(model.calls).toBeGreaterThan(0);
        expect(Array.map(rows, ({ task }) => task)).toEqual(
          expect.arrayContaining(["status", "line"]),
        );
        expect(Array.some(rows, ({ outcome }) => outcome === "unavailable")).toBe(false);
        expect(
          Option.getOrNull(
            Option.flatMap(
              Array.findFirst(rows, ({ task }) => task === "line"),
              ({ costUsd }) => Option.fromNullable(costUsd),
            ),
          ),
        ).toBeGreaterThan(0);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes the card once its quiet window is due and clears the window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, nowMs, payload } = yield* conversationWithWindow;

        expect(payload).toEqual({
          teamId: TEAM_ID,
          postId,
          deadlineAt: nowMs + 15_000,
          restartKey: null,
        });

        yield* runCardRefreshJob(payload);

        expect(yield* db.cardTaskLog.count({ where: { postId } })).toBe(0);

        yield* TestClock.adjust(Duration.seconds(15));
        yield* runCardRefreshJob(payload);

        const requestKey = cardRequestKey(payload);
        const tasks = yield* db.cardTaskLog.findMany({
          where: { requestKey },
          select: { task: true, outcome: true, costUsd: true },
        });

        expect(requestKey).toBe(`refresh-conversation-card-${postId}-${nowMs + 15_000}`);
        expect(Array.map(tasks, ({ task }) => task)).toContain("line");
        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { whereStands: true, lineShown: true },
          }),
        ).toEqual({ whereStands: "Fabia is writing the launch email", lineShown: true });
        expect(Option.isNone(yield* readQuietWindow(cardWindowKey(postId)))).toBe(true);
        expect(
          Array.map(yield* scheduledJobs("sync-post-to-meilisearch"), (job) => job.payload),
        ).toContainEqual({ postId });
        expect(yield* scheduledJobs("find-conversation-overlap")).toMatchObject([
          { payload: { teamId: TEAM_ID, postId }, options: { delay: 120_000 } },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a job whose deadline a newer message has replaced",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, payload } = yield* conversationWithWindow;

        yield* TestClock.adjust(Duration.seconds(15));
        yield* runCardRefreshJob({ ...payload, deadlineAt: payload.deadlineAt - 1 });

        expect(yield* db.cardTaskLog.count({ where: { postId } })).toBe(0);

        yield* releaseCardWindow(payload);

        expect(Option.isNone(yield* readQuietWindow(cardWindowKey(postId)))).toBe(true);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "logs the card tasks and changes nothing in shadow visibility",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, payload } = yield* conversationWithWindow;
        const card = db.conversationCard.findUniqueOrThrow({
          where: { id: postId },
          select: { whereStands: true, titleText: true, revision: true },
        });
        const before = yield* card;

        yield* TestClock.adjust(Duration.seconds(15));
        yield* runCardRefreshJob(payload);

        const outcomes = yield* db.cardTaskLog.findMany({
          where: { requestKey: cardRequestKey(payload) },
          select: { outcome: true },
        });

        expect(outcomes.length).toBeGreaterThan(0);
        expect(Array.every(outcomes, ({ outcome }) => outcome === "logged")).toBe(true);
        expect(yield* card).toEqual(before);
      }).pipe(
        withFlagOn,
        withConfig([["STRUCTURING_VISIBILITY", "shadow"]]),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});

describe("a settled ask the signal cooldown deferred", () => {
  it.effect(
    "wakes the card window once at the cooldown end and asks then",
    () =>
      Effect.gen(function* () {
        const startMs = Date.now() - 30 * MINUTE;
        const planId = yield* sendAt({
          ctx: FABIA_CTX,
          text: "the export ships as CSV and PDF, with the PDF behind a flag",
          createdAt: startMs,
        });
        const postId = yield* fileIntoNewConversation([planId]);
        const reply = (text: string, minutes: number) =>
          sendAt({
            ctx: BRUNO_CTX,
            text,
            createdAt: startMs + minutes * MINUTE,
            postId,
            replyToMessageId: planId,
          });
        const margin = Duration.toMillis(SETTLED_WAKE_MARGIN);
        const wakeAt = startMs + 7 * MINUTE + margin;
        const wake: CardRefresh = {
          teamId: TEAM_ID,
          postId,
          deadlineAt: wakeAt,
          restartKey: SETTLED_WAKE_KEY,
        };

        yield* runMutator(commentReactionClientMutators.create, {
          args: { emoji: "👍", commentId: planId, id: createId(), createdAt: startMs + MINUTE },
          ctx: BRUNO_CTX,
        });
        yield* refreshThroughWindow(postId, startMs + 2 * MINUTE);

        expect(yield* settledWakes).toEqual([]);

        yield* reply("ok", 3);
        yield* refreshThroughWindow(postId, startMs + 4 * MINUTE);
        yield* reply("great", 5);
        yield* refreshThroughWindow(postId, startMs + 6 * MINUTE);

        const wakes = yield* settledWakes;

        expect(yield* settledAskTimes(postId)).toEqual([startMs + 2 * MINUTE]);
        expect(
          Array.map(wakes, ({ payload, idempotencyKey, options }) => ({
            payload,
            idempotencyKey,
            delay: options.delay,
          })),
        ).toEqual([
          {
            payload: wake,
            idempotencyKey: `${postId}-${wakeAt}-${SETTLED_WAKE_KEY}`,
            delay: 3 * MINUTE + margin,
          },
          {
            payload: wake,
            idempotencyKey: `${postId}-${wakeAt}-${SETTLED_WAKE_KEY}`,
            delay: MINUTE + margin,
          },
        ]);

        yield* TestClock.setTime(wakeAt);
        yield* runCardRefreshJob(wake);

        const reopened = wakeAt + Duration.toMillis(CARD_WINDOW.quietPeriod);

        expect(
          Option.map(yield* readQuietWindow(cardWindowKey(postId)), ({ deadlineAt }) => deadlineAt),
        ).toEqual(Option.some(reopened));
        expect(yield* scheduledJobs(CARD_REFRESH_JOB)).toContainEqual(
          expect.objectContaining({
            payload: { teamId: TEAM_ID, postId, deadlineAt: reopened, restartKey: null },
          }),
        );
        expect(yield* settledAskTimes(postId)).toHaveLength(1);

        yield* TestClock.setTime(reopened);
        yield* runCardRefreshJob({ ...wake, deadlineAt: reopened, restartKey: null });

        expect(yield* settledAskTimes(postId)).toEqual([startMs + 2 * MINUTE, reopened]);
        expect(yield* settledWakes).toHaveLength(2);
        expect(Option.isNone(yield* readQuietWindow(cardWindowKey(postId)))).toBe(true);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
