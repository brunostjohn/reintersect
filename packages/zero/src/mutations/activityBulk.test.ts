import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, migratedActivityFields, runMutator } from "#__test__/index";
import { activityBulkClientMutators } from "#mutations/activityBulk";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA_CTX = { ...BRUNO_CTX, memberId: FABIA_MEMBER_ID };

const AT = new Date("2026-10-11T09:00:00Z");

const WAITING: ActivityReasonEntry = {
  reason: "waitingOnYou",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-waiting",
  target: null,
  verb: "answer",
};

const DONE: ActivityReasonEntry = { ...WAITING, reason: "agentDone", tier: "worthKnowing" };

interface SeedOptions {
  readonly name: string;
  readonly unread: boolean;
  readonly request?: boolean;
  readonly memberId?: string;
  readonly snoozed?: boolean;
  readonly untilReply?: boolean;
}

const seed = Effect.fn("test.seedBulkRow")(function* ({
  name,
  unread,
  request = false,
  memberId = BRUNO_MEMBER_ID,
  snoozed = false,
  untilReply = false,
}: SeedOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const reasons = [request ? WAITING : DONE];

  yield* db.activityItem.create({
    data: {
      id,
      memberId,
      subjectKey: `agentChat:${name}`,
      subjectKind: "agentChat",
      subjectId: name,
      tier: request ? "needsYou" : "worthKnowing",
      reason: reasons[0]?.reason ?? "agentDone",
      reasonAt: AT,
      reasons,
      lastEventAt: AT,
      snoozedUntil: snoozed ? new Date(AT.getTime() + 86_400_000) : null,
      snoozeUntilReply: untilReply,
      ...migratedActivityFields({ subject: { kind: "agentChat", id: name }, reasons, unread }),
    },
  });

  return id;
});

const rowOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.activityItem.findUniqueOrThrow({ where: { id } }));

const bulkActions = Effect.flatMap(PrismaService, (db) =>
  db.activityBulkAction.findMany({ where: { memberId: BRUNO_MEMBER_ID } }),
);

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("[zero.client] activity bulk actions", () => {
  it.effect(
    "marks every visible unread row read and undoes exactly that set once",
    () =>
      withDbs(
        Effect.gen(function* () {
          const unread = yield* seed({ name: "unread", unread: true, request: true });
          const read = yield* seed({ name: "read", unread: false });
          const snoozed = yield* seed({ name: "snoozed", unread: true, snoozed: true });
          const untilReply = yield* seed({ name: "until-reply", unread: true, untilReply: true });
          const other = yield* seed({ name: "other", unread: true, memberId: FABIA_MEMBER_ID });
          const id = createId();

          yield* runMutator(activityBulkClientMutators.markAllRead, {
            args: { id },
            ctx: BRUNO_CTX,
          });

          expect(yield* rowOf(unread)).toMatchObject({ unread: false, hasOpenRequest: true });
          expect(yield* rowOf(snoozed)).toMatchObject({ unread: true });
          expect(yield* rowOf(untilReply)).toMatchObject({ unread: true });
          expect(yield* rowOf(other)).toMatchObject({ unread: true });
          expect(yield* bulkActions).toMatchObject([
            { id, kind: "markAllRead", affected: 1, skipped: 0, undoneAt: null },
          ]);

          const nothingLeft = createId();
          yield* runMutator(activityBulkClientMutators.markAllRead, {
            args: { id: nothingLeft },
            ctx: BRUNO_CTX,
          });
          expect((yield* bulkActions).map((action) => action.id)).toStrictEqual([id]);

          yield* runMutator(activityBulkClientMutators.undoBulk, { args: { id }, ctx: FABIA_CTX });
          expect(yield* rowOf(unread)).toMatchObject({ unread: false });

          yield* runMutator(activityBulkClientMutators.undoBulk, { args: { id }, ctx: BRUNO_CTX });
          expect(yield* rowOf(unread)).toMatchObject({ unread: true, hasOpenRequest: true });
          expect(yield* rowOf(read)).toMatchObject({ unread: false });

          yield* runMutator(activityBulkClientMutators.markAllRead, {
            args: { id: createId() },
            ctx: BRUNO_CTX,
          });
          yield* runMutator(activityBulkClientMutators.undoBulk, { args: { id }, ctx: BRUNO_CTX });
          expect(yield* rowOf(unread)).toMatchObject({ unread: false });
        }),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "deletes read rows, keeps the ones that still need you, and keeps one action per member",
    () =>
      withDbs(
        Effect.gen(function* () {
          const read = yield* seed({ name: "read", unread: false });
          const pending = yield* seed({ name: "pending", unread: false, request: true });
          const unread = yield* seed({ name: "unread", unread: true });
          const first = createId();
          const second = createId();

          yield* runMutator(activityBulkClientMutators.markAllRead, {
            args: { id: first },
            ctx: BRUNO_CTX,
          });
          yield* runMutator(activityBulkClientMutators.deleteAllRead, {
            args: { id: second },
            ctx: BRUNO_CTX,
          });

          expect((yield* rowOf(read)).deletedAt).not.toBeNull();
          expect((yield* rowOf(pending)).deletedAt).toBeNull();
          expect((yield* rowOf(unread)).deletedAt).not.toBeNull();
          expect(yield* bulkActions).toMatchObject([
            { id: second, kind: "deleteAllRead", affected: 2, skipped: 1 },
          ]);

          yield* runMutator(activityBulkClientMutators.undoBulk, {
            args: { id: second },
            ctx: BRUNO_CTX,
          });

          expect(yield* rowOf(read)).toMatchObject({ deletedAt: null });
          expect(yield* rowOf(unread)).toMatchObject({ deletedAt: null, unread: false });
          expect((yield* bulkActions)[0]?.undoneAt).not.toBeNull();
        }),
      ),
    { timeout: 30_000 },
  );
});
