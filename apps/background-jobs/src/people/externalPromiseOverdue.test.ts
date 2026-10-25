import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import {
  externalPromiseNudgeRecipient,
  scanOverdueExternalPromises,
} from "./externalPromiseOverdue.ts";

const DUE_AT = new Date("2026-10-02T00:00:00.000Z");
const MORNING_AFTER = Date.parse("2026-10-03T12:30:00.000Z");
const BEFORE_DUE = Date.parse("2026-10-01T12:30:00.000Z");

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), NotificationsTestLayer);

const scheduled = Effect.flatMap(NotificationsTest, (test) => test.getScheduledNotifications);

const seedPromises = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { timeZone: "UTC" } });

  const person = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "external",
      name: "Sam Lee",
      normalizedName: "sam lee",
      email: "sam-overdue@northwind.test",
    },
  });

  yield* db.personPromise.createMany({
    data: [
      {
        id: "person-promise-open",
        organizationId: REINTERSECT_ORG_ID,
        personId: person.id,
        owedToMemberId: BRUNO_MEMBER_ID,
        text: "Send the signed order form",
        dueAt: DUE_AT,
        source: "memo",
        sourceKey: "memo:overdue-memo:1",
      },
      {
        id: "person-promise-kept",
        organizationId: REINTERSECT_ORG_ID,
        personId: person.id,
        owedToMemberId: BRUNO_MEMBER_ID,
        text: "Send the security questionnaire",
        dueAt: DUE_AT,
        source: "memo",
        sourceKey: "memo:overdue-memo:2",
        status: "kept",
      },
    ],
  });
});

describe("externalPromiseNudgeRecipient", () => {
  const member = (id: string, deactivated = false) => ({ id, deactivated, timeZone: null });

  it("nudges the meeting organiser, else the member it was owed to, and never a gone member", () => {
    expect(
      externalPromiseNudgeRecipient({
        id: "p",
        dueAt: DUE_AT,
        owedTo: member("owed"),
        call: { createdBy: member("organiser") },
      }),
    ).toStrictEqual(Option.some(member("organiser")));
    expect(
      externalPromiseNudgeRecipient({ id: "p", dueAt: DUE_AT, owedTo: member("owed"), call: null }),
    ).toStrictEqual(Option.some(member("owed")));
    expect(
      externalPromiseNudgeRecipient({
        id: "p",
        dueAt: DUE_AT,
        owedTo: member("owed"),
        call: { createdBy: member("organiser", true) },
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("scanOverdueExternalPromises", () => {
  it.effect(
    "nudges once for an open outside promise past due, and never before it is due",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPromises;
        yield* TestClock.setTime(BEFORE_DUE);
        yield* scanOverdueExternalPromises;

        expect(yield* scheduled).toStrictEqual([]);

        yield* TestClock.setTime(MORNING_AFTER);
        yield* scanOverdueExternalPromises;
        yield* scanOverdueExternalPromises;

        const claimed = yield* db.personPromise.findMany({
          where: { id: { in: ["person-promise-open", "person-promise-kept"] } },
          orderBy: { id: "asc" },
          select: { id: true, overdueNotifiedAt: true },
        });

        expect(yield* scheduled).toStrictEqual([
          expect.objectContaining({
            id: "external-promise-overdue",
            payload: { personPromiseId: "person-promise-open" },
            idempotencyKey: "person-promise-open",
          }),
        ]);
        expect(claimed).toStrictEqual([
          { id: "person-promise-kept", overdueNotifiedAt: null },
          { id: "person-promise-open", overdueNotifiedAt: new Date(MORNING_AFTER) },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
