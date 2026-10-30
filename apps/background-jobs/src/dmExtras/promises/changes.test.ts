import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import type { PromiseRow } from "./write.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer, migratedActivityFields } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { applyPromiseChanges } from "./changes.ts";
import { loadOpenPromises } from "./open.ts";
import { promiseSourceKey, writePromises } from "./write.ts";

const SAID_AT = new Date("2026-10-12T09:00:00.000Z");

const FRIDAY = new Date("2026-10-16T17:00:00.000Z");

const MONDAY = new Date("2026-10-19T17:00:00.000Z");

const PAIR = { pairMemberAId: BRUNO_MEMBER_ID, pairMemberBId: FABIA_MEMBER_ID };

const DM_PROMISE: PromiseRow = {
  organizationId: REINTERSECT_ORG_ID,
  ownerMemberId: FABIA_MEMBER_ID,
  counterpartMemberIds: [BRUNO_MEMBER_ID],
  text: "Send Bruno the venue shortlist",
  dueAt: Option.some(FRIDAY),
  source: "dm",
  sourceKey: promiseSourceKey("dm", "dm-commitment", 0),
  dmMessageId: "dm-commitment",
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
  ...PAIR,
  confidence: 0.92,
  probable: false,
  taskLogId: null,
};

const CIRCLE_PROMISE: PromiseRow = {
  organizationId: REINTERSECT_ORG_ID,
  ownerMemberId: BRUNO_MEMBER_ID,
  counterpartMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
  text: "Send everyone the offsite notes",
  dueAt: Option.none(),
  source: "circleChat",
  sourceKey: promiseSourceKey("circleChat", "chat-commitment", 0),
  dmMessageId: null,
  chatMessageId: null,
  callId: null,
  teamId: ALL_HANDS_TEAM_ID,
  postId: null,
  pairMemberAId: null,
  pairMemberBId: null,
  confidence: 0.81,
  probable: false,
  taskLogId: null,
};

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), RedisTestLayer);

const seedDmLines = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.createMany({
    data: Array.map(["dm-commitment", "dm-change"], (id, index) => ({
      id,
      fromMemberId: FABIA_MEMBER_ID,
      toMemberId: BRUNO_MEMBER_ID,
      content: textDocument("line"),
      createdAt: new Date(SAID_AT.getTime() + index * 60_000),
    })),
  });
});

const openDmPromises = loadOpenPromises({ where: PAIR, byConversation: false, lineTimes: {} });

const openCirclePromises = loadOpenPromises({
  where: { teamId: ALL_HANDS_TEAM_ID },
  byConversation: true,
  lineTimes: {},
});

const NO_CHANGES = { revisions: [], withdrawals: [], releases: [] };

const REDATE = {
  alias: "P1",
  messageId: "dm-change",
  authorId: FABIA_MEMBER_ID,
  text: "Send Bruno the venue shortlist",
  dueAt: Option.some(MONDAY),
  confidence: 0.9,
  ordinal: 0,
};

const redate = Effect.gen(function* () {
  const { stored } = yield* openDmPromises;

  return yield* applyPromiseChanges({
    taskLogId: "task-change",
    source: "dm",
    stored,
    settlement: { ...NO_CHANGES, revisions: [REDATE] },
    postOf: {},
  });
});

const closure = (messageId: string, authorId: string) => ({
  alias: "P1",
  messageId,
  authorId,
  confidence: 0.9,
});

const promiseRows = Effect.flatMap(PrismaService, (db) =>
  db.memberPromise.findMany({
    select: {
      id: true,
      text: true,
      dueAt: true,
      status: true,
      sourceKey: true,
      dmMessageId: true,
      statusChangedById: true,
      dueNotifiedAt: true,
      overdueNotifiedAt: true,
    },
  }),
);

const revisionRows = Effect.flatMap(PrismaService, (db) =>
  db.memberPromiseRevision.findMany({
    orderBy: [{ createdAt: "asc" }, { changeKey: "asc" }],
    select: {
      kind: true,
      changeKey: true,
      byMemberId: true,
      previousSourceKey: true,
      previousText: true,
      previousDueAt: true,
    },
  }),
);

const captured = (name: string) =>
  Effect.map(
    Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents),
    (events) =>
      Array.map(
        Array.filter(events, ({ event }) => event === name),
        ({ properties }) => properties,
      ),
  );

describe("applyPromiseChanges for a re-date", () => {
  it.effect(
    "moves the same promise to the newer line, keeps what it was, and does it once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDmLines;
        const [created] = yield* writePromises([DM_PROMISE]);

        yield* db.memberPromise.updateMany({
          data: { dueNotifiedAt: SAID_AT, overdueNotifiedAt: SAID_AT },
        });

        expect(yield* redate).toStrictEqual({ revised: 1, withdrawn: 0, released: 0 });
        expect(yield* promiseRows).toStrictEqual([
          {
            id: created?.id,
            text: "Send Bruno the venue shortlist",
            dueAt: MONDAY,
            status: "open",
            sourceKey: "dm:dm-change:0",
            dmMessageId: "dm-change",
            statusChangedById: null,
            dueNotifiedAt: null,
            overdueNotifiedAt: null,
          },
        ]);
        expect(yield* revisionRows).toStrictEqual([
          {
            kind: "revised",
            changeKey: "dm:dm-change",
            byMemberId: FABIA_MEMBER_ID,
            previousSourceKey: "dm:dm-commitment:0",
            previousText: "Send Bruno the venue shortlist",
            previousDueAt: FRIDAY,
          },
        ]);
        expect(yield* captured("promise_revised")).toStrictEqual([
          expect.objectContaining({
            promise_id: created?.id,
            source: "dm",
            due_changed: true,
            has_due: true,
          }),
        ]);

        const moved = yield* db.memberPromise.findUniqueOrThrow({
          where: { id: created?.id ?? "" },
          select: { movedFromDueAt: true, movedAt: true },
        });

        expect(moved.movedFromDueAt).toStrictEqual(FRIDAY);
        expect(moved.movedAt).toBeInstanceOf(Date);

        expect(yield* redate).toStrictEqual({ revised: 0, withdrawn: 0, released: 0 });
        expect(yield* writePromises([DM_PROMISE])).toStrictEqual([]);
        expect(yield* promiseRows).toHaveLength(1);
        expect(yield* revisionRows).toHaveLength(1);
        expect(yield* captured("promise_revised")).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the promise's history when the line it was moved to is deleted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDmLines;
        const [created] = yield* writePromises([DM_PROMISE]);
        const promiseId = created?.id ?? "";

        yield* redate;
        yield* db.memberChatMessage.delete({ where: { id: "dm-change" } });

        expect(yield* promiseRows).toStrictEqual([]);
        expect(
          yield* db.memberPromiseRevision.findMany({
            where: { promiseId },
            select: {
              kind: true,
              organizationId: true,
              source: true,
              previousText: true,
              previousDueAt: true,
              text: true,
              dueAt: true,
              taskLogId: true,
            },
          }),
        ).toStrictEqual([
          {
            kind: "revised",
            organizationId: REINTERSECT_ORG_ID,
            source: "dm",
            previousText: "Send Bruno the venue shortlist",
            previousDueAt: FRIDAY,
            text: "Send Bruno the venue shortlist",
            dueAt: MONDAY,
            taskLogId: "task-change",
          },
        ]);
        expect(
          yield* db.memberPromiseEvent.findMany({
            where: { promiseId },
            select: { kind: true, lineMessageId: true, dueAt: true },
          }),
        ).toStrictEqual([{ kind: "created", lineMessageId: "dm-commitment", dueAt: FRIDAY }]);
        expect(yield* writePromises([DM_PROMISE])).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "removes the notice already sent for the old date and leaves the owner's Activity row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDmLines;
        const [created] = yield* writePromises([DM_PROMISE]);
        const promiseId = created?.id ?? "";
        const notice = yield* db.notification.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            body: "Send Bruno the venue shortlist",
            data: { promiseId, overdue: false },
            notificationType: "promise-due",
          },
          select: { id: true },
        });
        const other = yield* db.notification.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            body: "Another promise",
            data: { promiseId: "another-promise", overdue: false },
            notificationType: "promise-due",
          },
          select: { id: true },
        });
        const due: ActivityReasonEntry = {
          reason: "promiseDue",
          tier: "worthKnowing",
          actorId: null,
          at: SAID_AT.getTime(),
          sourceKey: notice.id,
          target: null,
          verb: "markDone",
        };

        yield* db.activityItem.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            subjectKey: activitySubjectKey("promise", promiseId),
            subjectKind: "promise",
            subjectId: promiseId,
            tier: due.tier,
            reason: due.reason,
            reasonAt: SAID_AT,
            reasons: [due],
            sourceKeys: [due.sourceKey],
            primaryVerb: due.verb,
            lastEventAt: SAID_AT,
            ...migratedActivityFields({
              subject: { kind: "promise", id: promiseId },
              reasons: [due],
            }),
          },
        });
        yield* redate.pipe(Effect.provide(FlagOn));

        expect(
          yield* db.notification.findMany({
            where: { notificationType: "promise-due" },
            select: { id: true },
          }),
        ).toStrictEqual([{ id: other.id }]);
        expect(
          yield* db.activityItem.findMany({
            where: { memberId: FABIA_MEMBER_ID, subjectKind: "promise" },
            select: { state: true, sourceKeys: true },
          }),
        ).toStrictEqual([{ state: "new", sourceKeys: [due.sourceKey] }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "records no move when only the wording changes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDmLines;
        yield* writePromises([DM_PROMISE]);
        const { stored } = yield* openDmPromises;

        yield* applyPromiseChanges({
          taskLogId: "task-change",
          source: "dm",
          stored,
          settlement: {
            ...NO_CHANGES,
            revisions: [
              {
                ...REDATE,
                text: "Send Bruno the full venue shortlist",
                dueAt: Option.some(FRIDAY),
              },
            ],
          },
          postOf: {},
        });

        expect(
          yield* db.memberPromise.findMany({
            select: { text: true, dueAt: true, movedFromDueAt: true, movedAt: true },
          }),
        ).toStrictEqual([
          {
            text: "Send Bruno the full venue shortlist",
            dueAt: FRIDAY,
            movedFromDueAt: null,
            movedAt: null,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("applyPromiseChanges for a promise taken back or released", () => {
  it.effect(
    "closes a promise its owner takes back, once",
    () =>
      Effect.gen(function* () {
        yield* seedDmLines;
        yield* writePromises([DM_PROMISE]);

        const takeBack = Effect.gen(function* () {
          const { stored } = yield* openDmPromises;

          return yield* applyPromiseChanges({
            taskLogId: "task-change",
            source: "dm",
            stored,
            settlement: { ...NO_CHANGES, withdrawals: [closure("dm-change", FABIA_MEMBER_ID)] },
            postOf: {},
          });
        });

        expect(yield* takeBack).toStrictEqual({ revised: 0, withdrawn: 1, released: 0 });
        expect(yield* promiseRows).toMatchObject([
          {
            status: "withdrawn",
            statusChangedById: FABIA_MEMBER_ID,
            sourceKey: "dm:dm-commitment:0",
            dmMessageId: "dm-commitment",
          },
        ]);
        expect(yield* revisionRows).toMatchObject([
          { kind: "withdrawn", changeKey: "dm:dm-change", byMemberId: FABIA_MEMBER_ID },
        ]);
        expect(yield* captured("promise_withdrawn")).toStrictEqual([
          expect.objectContaining({ source: "dm", by: "owner" }),
        ]);
        expect(yield* takeBack).toStrictEqual({ revised: 0, withdrawn: 0, released: 0 });
        expect(yield* writePromises([DM_PROMISE])).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "closes a promise when the only person it was made to releases it",
    () =>
      Effect.gen(function* () {
        yield* seedDmLines;
        yield* writePromises([DM_PROMISE]);
        const { stored } = yield* openDmPromises;

        expect(
          yield* applyPromiseChanges({
            taskLogId: "task-change",
            source: "dm",
            stored,
            settlement: { ...NO_CHANGES, releases: [closure("dm-release", BRUNO_MEMBER_ID)] },
            postOf: {},
          }),
        ).toStrictEqual({ revised: 0, withdrawn: 0, released: 1 });
        expect(yield* promiseRows).toMatchObject([
          { status: "withdrawn", statusChangedById: BRUNO_MEMBER_ID },
        ]);
        expect(yield* revisionRows).toMatchObject([
          { kind: "released", changeKey: "dm:dm-release", byMemberId: BRUNO_MEMBER_ID },
        ]);
        expect(yield* captured("promise_withdrawn")).toStrictEqual([
          expect.objectContaining({ source: "dm", by: "counterpart" }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a promise made to two people open until both have released it",
    () =>
      Effect.gen(function* () {
        yield* writePromises([CIRCLE_PROMISE]);

        const release = (messageId: string, authorId: string) =>
          Effect.gen(function* () {
            const { stored } = yield* openCirclePromises;

            return yield* applyPromiseChanges({
              taskLogId: "task-change",
              source: "circleChat",
              stored,
              settlement: { ...NO_CHANGES, releases: [closure(messageId, authorId)] },
              postOf: {},
            });
          });

        expect(yield* release("chat-release-1", FABIA_MEMBER_ID)).toStrictEqual({
          revised: 0,
          withdrawn: 0,
          released: 0,
        });
        expect(yield* promiseRows).toMatchObject([{ status: "open" }]);
        expect(yield* release("chat-release-1", FABIA_MEMBER_ID)).toMatchObject({ released: 0 });
        expect(yield* release("chat-release-2", AUSTIN_MEMBER_ID)).toMatchObject({ released: 1 });
        expect(yield* promiseRows).toMatchObject([
          { status: "withdrawn", statusChangedById: AUSTIN_MEMBER_ID },
        ]);
        expect(yield* revisionRows).toMatchObject([
          { kind: "released", byMemberId: FABIA_MEMBER_ID },
          { kind: "released", byMemberId: AUSTIN_MEMBER_ID },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("applyPromiseChanges from imported history", () => {
  it.effect(
    "marks a change read from imported history as from_history and leaves a live one unmarked",
    () =>
      Effect.gen(function* () {
        yield* seedDmLines;
        yield* writePromises([DM_PROMISE]);
        yield* redate;

        const { stored } = yield* openDmPromises;

        yield* applyPromiseChanges({
          taskLogId: "task-history",
          source: "dm",
          stored,
          settlement: { ...NO_CHANGES, withdrawals: [closure("dm-history", FABIA_MEMBER_ID)] },
          postOf: {},
          fromHistory: true,
        });

        const fromHistoryOf = (name: string) =>
          Effect.map(captured(name), (events) =>
            Array.map(events, (properties) => properties?.from_history),
          );

        expect(yield* fromHistoryOf("promise_revised")).toStrictEqual([undefined]);
        expect(yield* fromHistoryOf("promise_withdrawn")).toStrictEqual([true]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
