import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer } from "effect";
import { PromiseDueNotification } from "#notifications/promiseDue";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { DmExtrasActivitySourcesLive } from "./activitySources.ts";
import { PROMISE_CHECK_JOB, PROMISE_PROMPT_VERSION } from "./constants.ts";
import { DmExtrasSchedulingLive } from "./schedulingLive.ts";
import { fireDueFollowUps, queuePromiseChecks } from "./sweep.ts";

const NOW = Date.parse("2026-10-12T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const ASKED_AT = NOW - 2 * HOUR;

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  NotificationsTestLayer,
  BackgroundJobsTestLayer,
  DmExtrasSchedulingLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
);

const deliveryLayer = DmExtrasActivitySourcesLive.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const datedJob = (promiseId: string, dueAt: number, phase: "due" | "overdue") => ({
  payload: {
    promiseId,
    phase,
    dueAt,
    checkKey: expect.stringMatching(new RegExp(`^${dueAt}:${phase}:\\d+$`)),
  },
  idempotencyKey: expect.stringMatching(new RegExp(`^${promiseId}-${dueAt}-${phase}-\\d+$`)),
});

const dueJob = (promiseId: string, dueAt: number) => datedJob(promiseId, dueAt, "due");

const overdueJob = (promiseId: string, dueAt: number) => datedJob(promiseId, dueAt, "overdue");

const idleJob = (promiseId: string, day: string) => ({
  payload: { promiseId, phase: "idle", dueAt: null, checkKey: `idle:${day}` },
  idempotencyKey: `${promiseId}-idle-${day}`,
});

const queuedChecks = Effect.map(
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs),
  (jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === PROMISE_CHECK_JOB),
      ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
    ),
);

const scheduled = (notificationId: string) =>
  Effect.map(
    Effect.flatMap(NotificationsTest, ({ getScheduledNotifications }) => getScheduledNotifications),
    (notifications) =>
      Array.map(
        Array.filter(notifications, ({ id }) => id === notificationId),
        ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
      ),
  );

interface PromiseSeed {
  readonly key: string;
  readonly dueAt: Date | null;
  readonly status?: "open" | "done" | "dropped" | "withdrawn";
  readonly dueNotifiedAt?: Date | null;
  readonly overdueNotifiedAt?: Date | null;
  readonly createdAt?: Date;
}

const seedPromise = Effect.fn("test.seedPromise")(function* ({
  key,
  dueAt,
  status = "open",
  dueNotifiedAt = null,
  overdueNotifiedAt = null,
  createdAt = new Date(NOW - 2 * HOUR),
}: PromiseSeed) {
  const db = yield* PrismaService;

  const { id } = yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId: BRUNO_MEMBER_ID,
      text: `Send the ${key} notes`,
      dueAt,
      status,
      source: "dm",
      sourceKey: `dm:${key}:0`,
      dueNotifiedAt,
      overdueNotifiedAt,
      createdAt,
      confidence: 0.9,
      extractorVersion: PROMISE_PROMPT_VERSION,
    },
    select: { id: true },
  });

  return id;
});

interface DmSeed {
  readonly id: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly text: string;
  readonly atMs: number;
}

const seedDm = Effect.fn("test.seedDm")(function* ({
  id,
  fromMemberId,
  toMemberId,
  text,
  atMs,
}: DmSeed) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: { id, fromMemberId, toMemberId, content: textDocument(text), createdAt: new Date(atMs) },
  });
});

interface ChatSeed {
  readonly id: string;
  readonly authorId: string;
  readonly text: string;
  readonly atMs: number;
  readonly replyToMessageId?: string | null;
}

const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  id,
  authorId,
  text,
  atMs,
  replyToMessageId = null,
}: ChatSeed) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      authorId,
      content: textDocument(text),
      createdAt: new Date(atMs),
      replyToMessageId,
    },
  });
});

interface FollowUpSeed {
  readonly id: string;
  readonly memberId: string;
  readonly kind: "noReplyBy" | "remindMe";
  readonly dueAtMs: number;
  readonly status?: "pending" | "fired" | "answered" | "cancelled";
  readonly partnerMemberId?: string | null;
  readonly dmMessageId?: string | null;
  readonly chatMessageId?: string | null;
}

const seedFollowUp = Effect.fn("test.seedFollowUp")(function* ({
  id,
  memberId,
  kind,
  dueAtMs,
  status = "pending",
  partnerMemberId = null,
  dmMessageId = null,
  chatMessageId = null,
}: FollowUpSeed) {
  const db = yield* PrismaService;

  yield* db.followUp.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      memberId,
      kind,
      dueAt: new Date(dueAtMs),
      status,
      partnerMemberId,
      dmMessageId,
      chatMessageId,
      teamId: chatMessageId === null ? null : ALL_HANDS_TEAM_ID,
    },
  });
});

const followUpStates = Effect.flatMap(PrismaService, (db) =>
  db.followUp.findMany({
    where: { id: { startsWith: "fu-" } },
    select: { id: true, status: true, firedAt: true, closedAt: true },
    orderBy: { id: "asc" },
  }),
);

describe("queuePromiseChecks", () => {
  it.effect(
    "queues one re-read for each open promise coming due or well past due",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recentlyDue = yield* seedPromise({
          key: "recently-due",
          dueAt: new Date(NOW - 30 * MINUTE),
        });
        const dueSoon = yield* seedPromise({ key: "due-soon", dueAt: new Date(NOW + HOUR) });
        const overdue = yield* seedPromise({ key: "overdue", dueAt: new Date(NOW - 2 * HOUR) });
        yield* seedPromise({ key: "later", dueAt: new Date(NOW + 3 * HOUR) });
        yield* seedPromise({ key: "done", dueAt: new Date(NOW + HOUR), status: "done" });
        yield* seedPromise({
          key: "dropped",
          dueAt: new Date(NOW - 2 * HOUR),
          status: "dropped",
        });
        yield* seedPromise({
          key: "taken-back",
          dueAt: new Date(NOW + HOUR),
          status: "withdrawn",
        });
        yield* seedPromise({
          key: "taken-back-late",
          dueAt: new Date(NOW - 2 * HOUR),
          status: "withdrawn",
        });
        yield* seedPromise({
          key: "already-told",
          dueAt: new Date(NOW + HOUR),
          dueNotifiedAt: new Date(NOW - HOUR),
        });
        yield* seedPromise({
          key: "already-chased",
          dueAt: new Date(NOW - 2 * HOUR),
          overdueNotifiedAt: new Date(NOW - HOUR),
        });

        expect(yield* queuePromiseChecks(NOW)).toStrictEqual({ due: 2, overdue: 1, idle: 0 });
        expect(yield* queuedChecks).toStrictEqual([
          dueJob(recentlyDue, NOW - 30 * MINUTE),
          dueJob(dueSoon, NOW + HOUR),
          overdueJob(overdue, NOW - 2 * HOUR),
        ]);
        expect(yield* scheduled("promise-due")).toStrictEqual([]);
        expect(
          yield* db.memberPromise.findMany({
            where: { id: { in: [recentlyDue, dueSoon, overdue] } },
            select: { id: true, dueNotifiedAt: true, overdueNotifiedAt: true },
            orderBy: { dueAt: "asc" },
          }),
        ).toEqual([
          { id: overdue, dueNotifiedAt: null, overdueNotifiedAt: new Date(NOW) },
          { id: recentlyDue, dueNotifiedAt: new Date(NOW), overdueNotifiedAt: null },
          { id: dueSoon, dueNotifiedAt: new Date(NOW), overdueNotifiedAt: null },
        ]);

        expect(yield* queuePromiseChecks(NOW)).toStrictEqual({ due: 0, overdue: 0, idle: 0 });
        expect(yield* queuedChecks).toHaveLength(3);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "follows a due-soon re-read with one overdue re-read once the promise slips",
    () =>
      Effect.gen(function* () {
        const promiseId = yield* seedPromise({ key: "slipping", dueAt: new Date(NOW + HOUR) });

        yield* queuePromiseChecks(NOW);
        yield* queuePromiseChecks(NOW + 3 * HOUR);
        yield* queuePromiseChecks(NOW + 4 * HOUR);

        expect(yield* queuedChecks).toStrictEqual([
          dueJob(promiseId, NOW + HOUR),
          overdueJob(promiseId, NOW + HOUR),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "queues a re-read for the new date after a promise that was already chased is re-dated",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const promiseId = yield* seedPromise({ key: "moved", dueAt: new Date(NOW + HOUR) });

        yield* queuePromiseChecks(NOW);
        yield* db.memberPromise.update({
          where: { id: promiseId },
          data: { dueAt: new Date(NOW + 30 * HOUR), dueNotifiedAt: null, overdueNotifiedAt: null },
        });
        yield* queuePromiseChecks(NOW + 2 * HOUR);
        yield* queuePromiseChecks(NOW + 29 * HOUR);

        expect(yield* queuedChecks).toStrictEqual([
          dueJob(promiseId, NOW + HOUR),
          dueJob(promiseId, NOW + 30 * HOUR),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "queues an undated promise once a day for thirty days, and leaves an undone one alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const fresh = yield* seedPromise({
          key: "undated",
          dueAt: null,
          createdAt: new Date(NOW - 3 * HOUR),
        });
        const readYesterday = yield* seedPromise({ key: "read-yesterday", dueAt: null });
        const readToday = yield* seedPromise({ key: "read-today", dueAt: null });
        const undone = yield* seedPromise({ key: "undone", dueAt: null });

        yield* seedPromise({
          key: "old",
          dueAt: null,
          createdAt: new Date(NOW - 31 * 24 * HOUR),
        });
        yield* seedPromise({ key: "closed", dueAt: null, status: "done" });
        yield* db.memberPromiseCheck.createMany({
          data: Array.map(
            [
              { promiseId: readYesterday, checkedAt: new Date(NOW - 24 * HOUR), undoneAt: null },
              { promiseId: readToday, checkedAt: new Date(NOW - HOUR), undoneAt: null },
              {
                promiseId: undone,
                checkedAt: new Date(NOW - 24 * HOUR),
                undoneAt: new Date(NOW - 23 * HOUR),
              },
            ],
            (check) => ({
              ...check,
              checkKey: "idle:earlier",
              verdict: "stands" as const,
              readThroughAt: check.checkedAt,
              messageCount: 1,
              extractorVersion: "test",
            }),
          ),
        });

        expect(yield* queuePromiseChecks(NOW)).toStrictEqual({ due: 0, overdue: 0, idle: 2 });
        expect(yield* queuedChecks).toStrictEqual([
          idleJob(fresh, "2026-10-12"),
          idleJob(readYesterday, "2026-10-12"),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("PromiseDueNotification", () => {
  it.effect(
    "goes to the owner only while the promise is open and still due when the job said",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const dueAt = NOW + HOUR;
        const promiseId = yield* seedPromise({ key: "scheduled", dueAt: new Date(dueAt) });
        const recipients = (scheduledFor: number) =>
          PromiseDueNotification.membersToNotify(
            { promiseId, overdue: false, dueAt: scheduledFor },
            {},
          );

        expect(yield* recipients(dueAt)).toStrictEqual([BRUNO_MEMBER_ID]);

        yield* db.memberPromise.update({
          where: { id: promiseId },
          data: { dueAt: new Date(NOW + 30 * HOUR) },
        });

        expect(yield* recipients(dueAt)).toStrictEqual([]);
        expect(yield* recipients(NOW + 30 * HOUR)).toStrictEqual([BRUNO_MEMBER_ID]);

        yield* db.memberPromise.update({
          where: { id: promiseId },
          data: { status: "withdrawn" },
        });

        expect(yield* recipients(NOW + 30 * HOUR)).toStrictEqual([]);
      }).pipe(Effect.provide(deliveryLayer)),
    { timeout: 60_000 },
  );
});

describe("fireDueFollowUps", () => {
  it.effect(
    "fires due reminders and unanswered DM follow-ups, and closes the ones the partner answered",
    () =>
      Effect.gen(function* () {
        yield* seedDm({
          id: "dm-question",
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          text: "Which venue did you book for the offsite?",
          atMs: ASKED_AT,
        });
        yield* seedDm({
          id: "dm-answer",
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          text: "The one by the river",
          atMs: ASKED_AT + 5 * MINUTE,
        });
        yield* seedFollowUp({
          id: "fu-1-remind-me",
          memberId: BRUNO_MEMBER_ID,
          kind: "remindMe",
          dueAtMs: NOW - 5 * MINUTE,
          partnerMemberId: FABIA_MEMBER_ID,
          dmMessageId: "dm-answer",
        });
        yield* seedFollowUp({
          id: "fu-2-dm-answered",
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dueAtMs: NOW - 4 * MINUTE,
          partnerMemberId: FABIA_MEMBER_ID,
          dmMessageId: "dm-question",
        });
        yield* seedFollowUp({
          id: "fu-3-dm-unanswered",
          memberId: FABIA_MEMBER_ID,
          kind: "noReplyBy",
          dueAtMs: NOW - 3 * MINUTE,
          partnerMemberId: BRUNO_MEMBER_ID,
          dmMessageId: "dm-answer",
        });
        yield* seedFollowUp({
          id: "fu-4-not-due",
          memberId: BRUNO_MEMBER_ID,
          kind: "remindMe",
          dueAtMs: NOW + HOUR,
          partnerMemberId: FABIA_MEMBER_ID,
          dmMessageId: "dm-question",
        });
        yield* seedFollowUp({
          id: "fu-5-cancelled",
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dueAtMs: NOW - 6 * MINUTE,
          status: "cancelled",
          partnerMemberId: FABIA_MEMBER_ID,
          dmMessageId: "dm-question",
        });

        expect(yield* fireDueFollowUps(NOW)).toStrictEqual({ fired: 2, answered: 1 });
        expect(yield* scheduled("follow-up-due")).toStrictEqual([
          {
            payload: { followUpId: "fu-1-remind-me" },
            idempotencyKey: `fu-1-remind-me-${NOW - 5 * MINUTE}`,
          },
          {
            payload: { followUpId: "fu-3-dm-unanswered" },
            idempotencyKey: `fu-3-dm-unanswered-${NOW - 3 * MINUTE}`,
          },
        ]);
        expect(yield* followUpStates).toEqual([
          { id: "fu-1-remind-me", status: "fired", firedAt: new Date(NOW), closedAt: null },
          { id: "fu-2-dm-answered", status: "answered", firedAt: null, closedAt: new Date(NOW) },
          { id: "fu-3-dm-unanswered", status: "fired", firedAt: new Date(NOW), closedAt: null },
          { id: "fu-4-not-due", status: "pending", firedAt: null, closedAt: null },
          { id: "fu-5-cancelled", status: "cancelled", firedAt: null, closedAt: null },
        ]);

        expect(yield* fireDueFollowUps(NOW + MINUTE)).toStrictEqual({ fired: 0, answered: 0 });
        expect(yield* scheduled("follow-up-due")).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes a circle chat follow-up once someone else replies inline, but not on the owner's own bump",
    () =>
      Effect.gen(function* () {
        yield* seedChatMessage({
          id: "chat-question",
          authorId: BRUNO_MEMBER_ID,
          text: "Can someone review the pricing copy?",
          atMs: ASKED_AT,
        });
        yield* seedChatMessage({
          id: "chat-answer",
          authorId: FABIA_MEMBER_ID,
          text: "Reviewed, two small fixes",
          atMs: ASKED_AT + 5 * MINUTE,
          replyToMessageId: "chat-question",
        });
        yield* seedChatMessage({
          id: "chat-unanswered",
          authorId: BRUNO_MEMBER_ID,
          text: "Who owns the launch email?",
          atMs: ASKED_AT,
        });
        yield* seedChatMessage({
          id: "chat-bump",
          authorId: BRUNO_MEMBER_ID,
          text: "Anyone?",
          atMs: ASKED_AT + 5 * MINUTE,
          replyToMessageId: "chat-unanswered",
        });
        yield* seedFollowUp({
          id: "fu-1-chat-answered",
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dueAtMs: NOW - 2 * MINUTE,
          chatMessageId: "chat-question",
        });
        yield* seedFollowUp({
          id: "fu-2-chat-own-bump",
          memberId: BRUNO_MEMBER_ID,
          kind: "noReplyBy",
          dueAtMs: NOW - MINUTE,
          chatMessageId: "chat-unanswered",
        });

        expect(yield* fireDueFollowUps(NOW)).toStrictEqual({ fired: 1, answered: 1 });
        expect(yield* scheduled("follow-up-due")).toStrictEqual([
          {
            payload: { followUpId: "fu-2-chat-own-bump" },
            idempotencyKey: `fu-2-chat-own-bump-${NOW - MINUTE}`,
          },
        ]);
        expect(yield* followUpStates).toEqual([
          { id: "fu-1-chat-answered", status: "answered", firedAt: null, closedAt: new Date(NOW) },
          { id: "fu-2-chat-own-bump", status: "fired", firedAt: new Date(NOW), closedAt: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
