import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { CardRefresh } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Duration, Effect, Layer, Option, Schema, TestClock } from "effect";
import { LINE_RETRY_DELAY } from "#circleChat/cards/lineRetry";
import { CardTaskModel } from "#circleChat/cards/model";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { cardRequestKey, runCardRefreshJob } from "./card.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  createConversation,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withFlagOn,
} from "./testFixtures.ts";
import {
  CARD_REFRESH_JOB,
  CARD_WINDOW,
  cardWindowKey,
  lineRetryKey,
  lineRetryRevision,
} from "./windows.ts";

const ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
  },
  line: { line: "Fabia owns it" },
  title: { title: "Launch email owner" },
  settled: { agreed: false, statement: "", evidenceMessageIds: [], confidence: 0.9 },
};

const DRAFT_TEXT = "the draft is in the launch doc";

const DRAFTED_LINE = { line: "Fabia put the launch email draft in the launch doc for review" };

const answerFor = <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
  request.context.task === "line" && JSON.stringify(request.prompt).includes(DRAFT_TEXT)
    ? DRAFTED_LINE
    : ANSWERS[request.context.task];

const testLayer = Layer.mergeAll(
  StructuringTestLayer,
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Effect.succeed<CardModelResponse<A>>({
          value: Schema.decodeUnknownOption(request.schema)(answerFor(request)),
          costUsd: Option.some(0.001),
        }),
    }),
  ),
);

const RETRY_MS = Duration.toMillis(LINE_RETRY_DELAY);

const QUIET_MS = Duration.toMillis(CARD_WINDOW.quietPeriod);

const refreshThroughWindow = Effect.fn("test.refreshThroughWindow")(function* (
  postId: string,
  atMs: number,
) {
  const scheduling = yield* StructuringScheduling;

  const openedAt = atMs - QUIET_MS;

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

const lineRetries = Effect.map(scheduledJobs(CARD_REFRESH_JOB), (jobs) =>
  Array.filterMap(jobs, ({ payload }) =>
    Option.as(lineRetryRevision((payload as CardRefresh).restartKey), payload as CardRefresh),
  ),
);

const lineRows = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.cardTaskLog.findMany({
      where: { postId, task: "line", role: "primary" },
      orderBy: { createdAt: "asc" },
      select: { lineRetryAt: true, task: true },
    }),
  );

const taskRows = (payload: CardRefresh) =>
  Effect.flatMap(PrismaService, (db) =>
    db.cardTaskLog.findMany({
      where: { requestKey: cardRequestKey(payload), role: "primary" },
      select: { task: true },
    }),
  );

const statusChangeCount = (postId: string) =>
  Effect.flatMap(PrismaService, (db) => db.conversationStatusChange.count({ where: { postId } }));

const revisionOf = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.findUniqueOrThrow({ where: { id: postId }, select: { revision: true } }),
  ).pipe(Effect.map(({ revision }) => revision));

const conversation = Effect.gen(function* () {
  const postId = yield* createConversation("Launch plan");

  yield* send({ text: "who is writing the launch email?", postId });
  yield* send({ text: "I can take it", postId });

  return { postId, startMs: Date.now() + Duration.toMillis(Duration.hours(1)) };
});

describe("short line regeneration", () => {
  it.effect(
    "regenerates only a short line, exactly once, three minutes later",
    () =>
      Effect.gen(function* () {
        const { postId, startMs } = yield* conversation;

        yield* refreshThroughWindow(postId, startMs);

        const revision = yield* revisionOf(postId);
        const retryAt = startMs + RETRY_MS;

        expect(yield* lineRetries).toEqual([
          { teamId: TEAM_ID, postId, deadlineAt: retryAt, restartKey: lineRetryKey(revision) },
        ]);
        expect(yield* lineRows(postId)).toEqual([{ lineRetryAt: new Date(startMs), task: "line" }]);

        const statusChangesBefore = yield* statusChangeCount(postId);

        const retry: CardRefresh = {
          teamId: TEAM_ID,
          postId,
          deadlineAt: retryAt,
          restartKey: lineRetryKey(revision),
        };

        yield* TestClock.setTime(retryAt);
        yield* runCardRefreshJob(retry);

        expect(yield* revisionOf(postId)).toBe(revision);
        expect(yield* lineRows(postId)).toEqual([
          { lineRetryAt: new Date(startMs), task: "line" },
          { lineRetryAt: null, task: "line" },
        ]);
        expect(yield* taskRows(retry)).toEqual([{ task: "line" }]);
        expect(yield* statusChangeCount(postId)).toBe(statusChangesBefore);
        expect(Option.isNone(yield* readQuietWindow(cardWindowKey(postId)))).toBe(true);
        expect(yield* lineRetries).toHaveLength(1);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the retry once a newer message has had the line rewritten",
    () =>
      Effect.gen(function* () {
        const { postId, startMs } = yield* conversation;

        yield* refreshThroughWindow(postId, startMs);

        const revision = yield* revisionOf(postId);

        yield* send({ text: DRAFT_TEXT, postId, createdAt: startMs + 1000 });
        yield* refreshThroughWindow(postId, startMs + RETRY_MS / 2);
        yield* TestClock.setTime(startMs + RETRY_MS);
        yield* runCardRefreshJob({
          teamId: TEAM_ID,
          postId,
          deadlineAt: startMs + RETRY_MS,
          restartKey: lineRetryKey(revision),
        });

        expect(yield* revisionOf(postId)).toBe(revision + 1);
        expect(yield* lineRetries).toHaveLength(1);
        expect(yield* lineRows(postId)).toEqual([
          { lineRetryAt: new Date(startMs), task: "line" },
          { lineRetryAt: null, task: "line" },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
