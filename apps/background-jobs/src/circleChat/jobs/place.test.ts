import type { AmbientWindowBounds } from "#circleChat/ambient/types";
import type { ScheduleChatBurstNotificationsOptions } from "#notifications/circleChat/types";
import type { CirclePass } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Duration, Effect, Option, TestClock } from "effect";
import { vi } from "vitest";
import { loadWindowMessages } from "#circleChat/ambient/load";
import { ambientWindowKey } from "#circleChat/ambient/window";
import { structuringLockId } from "#circleChat/place/circle";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { abandonPlaceJob, placeRequestKey, runPlaceJob } from "./place.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  advanceWindowsNow,
  CASCADE_ONLY,
  createConversation,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import { PLACE_JOB, placeWindowKey } from "./windows.ts";

const bursts = vi.hoisted(() => ({ calls: [] as ScheduleChatBurstNotificationsOptions[] }));

vi.mock("#notifications/circleChat/burst", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    scheduleChatBurstNotifications: (options: ScheduleChatBurstNotificationsOptions) =>
      EffectRuntime.sync(() => {
        bursts.calls.push(options);
      }),
  };
});

const placeJobs = Effect.map(scheduledJobs(PLACE_JOB), (jobs) =>
  Array.map(jobs, ({ payload, idempotencyKey, options }) => ({
    payload: payload as CirclePass,
    idempotencyKey,
    delay: options.delay,
  })),
);

const firstPlaceJob = Effect.flatMap(placeJobs, (jobs) => Effect.fromNullable(jobs[0]));

const placeWindow = readQuietWindow(placeWindowKey(TEAM_ID));

const cascadeOnly = withConfig(CASCADE_ONLY);

const attachReadyMemo = Effect.fn("test.place.readyMemo")(function* (
  commentId: string,
  transcribedAt: Date,
) {
  const db = yield* PrismaService;

  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: commentId,
      teamId: TEAM_ID,
      commentId,
    },
    select: { id: true },
  });

  yield* db.voiceMemo.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      teamId: TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 4000,
      status: "ready",
      transcribedAt,
    },
  });
});

describe("structure-chat-place", () => {
  it.effect(
    "runs a due window, files the messages and schedules every follow-up",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        bursts.calls.length = 0;

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const reply = yield* send({ text: "yes, copy is ready", replyToMessageId: explicit });
        const thanks = yield* send({ text: "thanks!" });

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        expect(job).toEqual({
          payload: { teamId: TEAM_ID, deadlineAt: 600, restartKey: null, more: 0, wait: 0 },
          idempotencyKey: `${TEAM_ID}-600`,
          delay: 600,
        });

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        const requestKey = placeRequestKey(job.payload);

        expect(requestKey).toBe(`structure-chat-place-${TEAM_ID}-600`);
        expect(
          yield* db.teamMessageBoardPostComment.findMany({
            where: { id: { in: [reply, thanks] } },
            select: { id: true, postId: true, filing: true },
            orderBy: { createdAt: "asc" },
          }),
        ).toEqual([
          { id: reply, postId, filing: "machine" },
          { id: thanks, postId: null, filing: "machine" },
        ]);
        expect(yield* db.messagePlacementLog.count({ where: { requestKey } })).toBe(2);
        expect(Option.isNone(yield* placeWindow)).toBe(true);
        expect(yield* scheduledJobs("structure-chat-recheck")).toEqual([
          expect.objectContaining({
            idempotencyKey: requestKey,
            payload: {
              teamId: TEAM_ID,
              placeRequestKey: requestKey,
              messageIds: [thanks],
              wait: 0,
            },
            options: expect.objectContaining({ delay: 50_000, attempts: 3 }),
          }),
        ]);
        expect(yield* scheduledJobs("refresh-conversation-card")).toEqual([
          expect.objectContaining({
            idempotencyKey: `${postId}-16000`,
            payload: { teamId: TEAM_ID, postId, deadlineAt: 16_000, restartKey: null },
            options: expect.objectContaining({ delay: 15_000, attempts: 3 }),
          }),
          expect.objectContaining({
            idempotencyKey: `${postId}-1300-state`,
            payload: { teamId: TEAM_ID, postId, deadlineAt: 1300, restartKey: "state" },
            options: expect.objectContaining({ delay: 300, attempts: 3 }),
          }),
        ]);
        expect(yield* scheduledJobs("bind-post-resources")).toEqual([
          expect.objectContaining({ payload: { postId } }),
        ]);
        expect(yield* scheduledJobs("bind-post-links")).toEqual([
          expect.objectContaining({ payload: { postId, derived: false } }),
        ]);
        expect(yield* scheduledJobs("extract-post-memories")).toEqual([
          expect.objectContaining({
            payload: { postId },
            options: expect.objectContaining({
              delay: 300_000,
              deduplication: expect.objectContaining({ id: `memory-post:${postId}` }),
            }),
          }),
        ]);
        expect(
          Array.map(yield* scheduledJobs("sync-comment-to-meilisearch"), ({ payload }) => payload),
        ).toEqual(expect.arrayContaining([{ commentId: reply }, { commentId: thanks }]));
        expect(bursts.calls).toEqual([{ teamId: TEAM_ID, messageIds: [reply] }]);
        expect(yield* placeJobs).toHaveLength(1);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "claims a held memo when placement files it and judges it in the window open at that moment",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* StructuringScheduling;

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const memo = yield* send({ text: "Voice memo", replyToMessageId: explicit });

        yield* attachReadyMemo(memo, new Date(400));
        yield* scheduling.advanceAmbient({
          teamId: TEAM_ID,
          activity: { id: createUlid(700), occurredAt: 700 },
        });
        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        const ambient = yield* readQuietWindow(ambientWindowKey(TEAM_ID));
        const claimed = yield* db.voiceMemo.findFirstOrThrow({
          where: { commentId: memo },
          select: { ambientAt: true },
        });
        const windowIds = (window: AmbientWindowBounds) =>
          Effect.map(
            loadWindowMessages({ teamId: TEAM_ID, window }),
            Array.map(({ id }) => id),
          );

        expect(claimed).toEqual({ ambientAt: new Date(1000) });
        expect(
          Option.map(ambient, ({ startedAt, lastActivityAt }) => [startedAt, lastActivityAt]),
        ).toEqual(Option.some([700, 1000]));
        expect(yield* windowIds({ fromMs: 700, throughMs: 1000 })).toEqual([memo]);
        expect(yield* windowIds({ fromMs: 400, throughMs: 400 })).toEqual([]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "judges a memo filed long after its transcript finished in the window its claim opens",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(200_000);

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const memo = yield* send({ text: "Voice memo", replyToMessageId: explicit });

        yield* attachReadyMemo(memo, new Date(400));
        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        expect(
          yield* db.voiceMemo.findFirstOrThrow({
            where: { commentId: memo },
            select: { ambientAt: true },
          }),
        ).toEqual({ ambientAt: new Date(201_000) });
        expect(
          Option.map(
            yield* readQuietWindow(ambientWindowKey(TEAM_ID)),
            ({ startedAt, lastActivityAt }) => [startedAt, lastActivityAt],
          ),
        ).toEqual(Option.some([201_000, 201_000]));
        expect(
          Array.map(
            yield* loadWindowMessages({
              teamId: TEAM_ID,
              window: { fromMs: 201_000, throughMs: 201_000 },
            }),
            ({ id }) => id,
          ),
        ).toEqual([memo]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a window alone before its deadline or once a newer deadline replaced it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* send({ text: "anyone around?" });

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* runPlaceJob(job.payload);
        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob({ ...job.payload, deadlineAt: job.payload.deadlineAt - 1 });

        expect(yield* db.messagePlacementLog.count({})).toBe(0);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: message },
            select: { filing: true },
          }),
        ).toEqual({ filing: "pending" });
        expect(Option.map(yield* placeWindow, ({ deadlineAt }) => deadlineAt)).toEqual(
          Option.some(600),
        );
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reschedules itself as a wait job while another pass holds the circle",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* send({ text: "anyone around?" });
        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* redis.synchronizedMutex(structuringLockId(TEAM_ID)).unsafeLock;
        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        const [, waiting] = yield* placeJobs;

        expect(waiting).toMatchObject({
          payload: { ...job.payload, wait: 1 },
          idempotencyKey: `${TEAM_ID}-600-wait-1`,
        });
        expect(waiting?.delay).toBeGreaterThanOrEqual(250);
        expect(waiting?.delay).toBeLessThanOrEqual(750);
        expect(Option.isSome(yield* placeWindow)).toBe(true);

        yield* runPlaceJob({ ...job.payload, wait: 1 });

        expect(Array.map(yield* placeJobs, ({ idempotencyKey }) => idempotencyKey)).toEqual([
          `${TEAM_ID}-600`,
          `${TEAM_ID}-600-wait-1`,
          `${TEAM_ID}-600-wait-2`,
        ]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "continues with a more job when more than ten messages are waiting",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messages = yield* Effect.forEach(Array.range(1, 11), (index) =>
          send({ text: `status update ${index}` }),
        );

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        const more = Array.filter(yield* placeJobs, ({ payload }) => payload.more > 0);

        expect(more).toEqual([
          {
            payload: { ...job.payload, more: 1 },
            idempotencyKey: `${TEAM_ID}-600-more-1`,
            delay: 0,
          },
        ]);

        yield* runPlaceJob({ ...job.payload, more: 1 });

        expect(
          yield* db.messagePlacementLog.count({
            where: { messageId: { in: messages }, pass: "place", role: "primary" },
          }),
        ).toBe(11);
        expect(Array.filter(yield* placeJobs, ({ payload }) => payload.more > 1)).toEqual([]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "abandons a dead pass: logs failed rows for its targets and releases the window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* send({ text: "anyone around?" });

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* abandonPlaceJob(job.payload);

        expect(
          yield* db.messagePlacementLog.findMany({
            where: { messageId: message },
            select: { requestKey: true, outcome: true, fallbackReason: true, role: true },
          }),
        ).toEqual([
          {
            requestKey: placeRequestKey(job.payload),
            outcome: "failed",
            fallbackReason: "final_failure",
            role: "primary",
          },
        ]);
        expect(Option.isNone(yield* placeWindow)).toBe(true);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a circle while the circle chat flag is off and still clears the window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* send({ text: "anyone around?" });

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        expect(yield* db.messagePlacementLog.count({})).toBe(0);
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: message },
            select: { filing: true },
          }),
        ).toEqual({ filing: "pending" });
        expect(Option.isNone(yield* placeWindow)).toBe(true);
        expect(yield* scheduledJobs("structure-chat-recheck")).toEqual([]);
      }).pipe(
        withConfig([...CASCADE_ONLY, ["IN_PLAYWRIGHT", "true"]]),
        Effect.provide(StructuringTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "logs every decision and applies nothing in shadow visibility",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        bursts.calls.length = 0;

        const postId = yield* createConversation("Pricing page launch");
        const explicit = yield* send({ text: "Shipping Friday?", postId });
        const reply = yield* send({ text: "yes, copy is ready", replyToMessageId: explicit });

        yield* advanceWindowsNow;

        const job = yield* firstPlaceJob;

        yield* TestClock.adjust(Duration.seconds(1));
        yield* runPlaceJob(job.payload);

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: reply },
            select: { postId: true, filing: true },
          }),
        ).toEqual({ postId: null, filing: "pending" });
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { messageId: reply, role: "primary" },
            select: { outcome: true, chosen: true },
          }),
        ).toEqual([{ outcome: "logged", chosen: postId }]);
        expect(yield* scheduledJobs("refresh-conversation-card")).toEqual([]);
        expect(yield* scheduledJobs("bind-post-resources")).toEqual([]);
        expect(yield* scheduledJobs("extract-post-memories")).toEqual([]);
        expect(yield* scheduledJobs("sync-comment-to-meilisearch")).toEqual([]);
        expect(bursts.calls).toEqual([]);
      }).pipe(
        withFlagOn,
        withConfig([...CASCADE_ONLY, ["STRUCTURING_VISIBILITY", "shadow"]]),
        Effect.provide(StructuringTestLayer),
      ),
    { timeout: 60_000 },
  );
});
