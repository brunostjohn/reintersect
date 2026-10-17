import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { counterpartPromiseOverdueSubject, possessive, promiserOf } from "./overdueCopy";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async (importOriginal) => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
    memoryExtrasOn: () => EffectRuntime.succeed(flags.extras),
  };
});

const { daysOverdue, overdueNudgeDue, scanOverdueCounterpartPromises } = await import("./overdue");

const DUE_AT = new Date("2026-10-02T00:00:00.000Z");
const DUBLIN = "Europe/Dublin";
const MORNING_AFTER = Date.parse("2026-10-03T07:30:00.000Z");
const CALL_ID = "overdue-call";

const claims = new Set<string>();

const RedisClaimsLayer = Layer.succeed(RedisClientService, {
  setIfAbsent: (key: string) =>
    Effect.sync(() => {
      if (claims.has(key)) return false;

      claims.add(key);

      return true;
    }),
  delete: (key: string) =>
    Effect.sync(() => {
      claims.delete(key);

      return 1;
    }),
} as never);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  NotificationsTestLayer,
  RedisClaimsLayer,
);

interface SeedPromiseOptions {
  readonly id: string;
  readonly keptAt?: Date | null;
}

const seedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { timeZone: DUBLIN } });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: `${CALL_ID}-post`,
      authorId: BRUNO_MEMBER_ID,
      teamId: ALL_HANDS_TEAM_ID,
      title: { type: "doc", content: [] },
      content: { type: "doc", content: [] },
    },
  });
  yield* db.call.create({
    data: {
      id: CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: `${CALL_ID}-post`,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `${CALL_ID}-share`,
      roomName: `call_${CALL_ID}`,
    },
  });
});

const seedPromise = Effect.fn("test.seedOverduePromise")(function* ({
  id,
  keptAt = null,
}: SeedPromiseOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "commitment",
      text: "Alex (Northwind) will send the SOC 2 Type II report",
      contentHash: id,
      tag: "counterpart_promise",
      dueAt: DUE_AT,
      keptAt,
      provenance: {
        create: {
          sourceKind: "call",
          sourceKey: `call:${CALL_ID}:v1:s4`,
          callId: CALL_ID,
          callTranscriptVersion: 1,
          callSegmentSeq: 4,
          observedAt: new Date("2026-09-29T10:00:00.000Z"),
        },
      },
    },
  });
});

const scheduled = Effect.flatMap(NotificationsTest, (test) => test.getScheduledNotifications);

beforeEach(() => {
  flags.extras = true;
  claims.clear();
});

describe("daysOverdue", () => {
  it("counts whole days late in the organiser's own calendar", () => {
    expect(daysOverdue({ dueAt: DUE_AT, now: new Date(MORNING_AFTER), timeZone: DUBLIN })).toBe(1);
    expect(
      daysOverdue({
        dueAt: DUE_AT,
        now: new Date("2026-10-02T23:30:00.000Z"),
        timeZone: DUBLIN,
      }),
    ).toBe(1);
    expect(
      daysOverdue({
        dueAt: DUE_AT,
        now: new Date("2026-10-02T23:30:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe(0);
  });

  it("waits for the morning after and gives up once the window has passed", () => {
    expect(overdueNudgeDue({ dueAt: DUE_AT, now: new Date(MORNING_AFTER), timeZone: DUBLIN })).toBe(
      true,
    );
    expect(
      overdueNudgeDue({
        dueAt: DUE_AT,
        now: new Date("2026-10-03T05:30:00.000Z"),
        timeZone: DUBLIN,
      }),
    ).toBe(false);
    expect(
      overdueNudgeDue({
        dueAt: DUE_AT,
        now: new Date("2026-10-07T07:30:00.000Z"),
        timeZone: DUBLIN,
      }),
    ).toBe(false);
  });
});

describe("counterpartPromiseOverdueSubject", () => {
  it("names who promised and when it was due", () => {
    const entities = [
      { name: "Alex Chen", type: "person" },
      { name: "Northwind", type: "organisation" },
    ];

    expect(promiserOf(entities)).toStrictEqual(Option.some("Northwind"));
    expect(promiserOf([{ name: "Alex Chen", type: "person" }])).toStrictEqual(
      Option.some("Alex Chen"),
    );
    expect(possessive("Acme Labs")).toBe("Acme Labs’");
    expect(
      counterpartPromiseOverdueSubject({
        dueAt: DUE_AT,
        late: 1,
        promiser: Option.some("Northwind"),
      }),
    ).toBe("Northwind’s promise was due yesterday");
    expect(
      counterpartPromiseOverdueSubject({ dueAt: DUE_AT, late: 3, promiser: Option.none() }),
    ).toBe("A promise from a call was due on Friday");
  });
});

describe("scanOverdueCounterpartPromises", () => {
  it.effect(
    "nudges the organiser once, the morning after, and only for open promises",
    () =>
      Effect.gen(function* () {
        yield* seedCall;
        yield* seedPromise({ id: "mem0overdueopenpromise01" });
        yield* seedPromise({
          id: "mem0overduekeptpromise01",
          keptAt: new Date("2026-10-02T10:00:00.000Z"),
        });
        yield* TestClock.setTime(Date.parse("2026-10-03T05:30:00.000Z"));
        yield* scanOverdueCounterpartPromises;

        expect(yield* scheduled).toStrictEqual([]);

        yield* TestClock.setTime(MORNING_AFTER);
        yield* scanOverdueCounterpartPromises;
        yield* scanOverdueCounterpartPromises;

        expect(yield* scheduled).toStrictEqual([
          expect.objectContaining({
            id: "counterpart-promise-overdue",
            payload: { callId: CALL_ID, memoryId: "mem0overdueopenpromise01" },
            idempotencyKey: "mem0overdueopenpromise01",
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays quiet while the workspace has the memory extras off",
    () =>
      Effect.gen(function* () {
        flags.extras = false;
        yield* seedCall;
        yield* seedPromise({ id: "mem0overdueopenpromise01" });
        yield* TestClock.setTime(MORNING_AFTER);
        yield* scanOverdueCounterpartPromises;

        expect(yield* scheduled).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
