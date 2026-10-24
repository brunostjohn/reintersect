import type { NotepadTurn } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  CIRCLE_ROUTINE_CAP,
  CIRCLE_WATCH_CAP,
  WORKSPACE_ROUTINE_CAP,
} from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { circleAgentSourceKey, claimTurn, listActions } from "#circleAgent/turnState";
import { makeCircleAgentWriteLedger } from "#circleAgent/writeLedger";
import {
  ASK_FOR_TIME_ZONE_MESSAGE,
  ONE_TIME_A_DAY_MESSAGE,
  UNKNOWN_TIME_ZONE_MESSAGE,
} from "./cadence";
import { CancelRoutineLive, CancelWatchLive } from "./cancelSchedules";
import {
  BOTH_DAYS_MESSAGE,
  CIRCLE_ROUTINE_CAP_MESSAGE,
  CreateRoutineLive,
  NO_DAYS_MESSAGE,
  WORKSPACE_ROUTINE_CAP_MESSAGE,
} from "./createRoutine";
import { CIRCLE_WATCH_CAP_MESSAGE, CreateWatchLive } from "./createWatch";
import {
  ROUTINE_LIMIT_MESSAGE,
  ROUTINE_NOT_HERE_MESSAGE,
  WATCH_NOT_HERE_MESSAGE,
} from "./scheduleMessages";
import { CircleAgentNotepadTurn } from "./types";

const TEST_TIMEOUT = { timeout: 60_000 };

const NOW = Date.parse("2026-10-22T15:00:00.000Z");

const POST_ID = testPostId(0);

const TestLayer = createAllDbsLayer({ seed: true });

const DIGEST = {
  title: "Monday digest",
  instruction: "Summarise last week's open questions and who owns each.",
  time: "09:00",
} as const;

const notepadServices = Effect.fn("test.scheduleServices")(function* (
  replyId: string,
  overrides: Partial<NotepadTurn> = {},
) {
  const claimed = yield* claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId }),
    organizationId: REINTERSECT_ORG_ID,
    postId: POST_ID,
    sourceReplyId: replyId,
    threadRootId: null,
    triggeredByMemberId: BRUNO_MEMBER_ID,
    trigger: "explicit",
  });
  const turn: NotepadTurn = {
    turnId: claimed.id,
    organizationId: REINTERSECT_ORG_ID,
    circleId: FRENS_TEAM_ID,
    visibility: "private",
    external: false,
    connected: false,
    audienceAllPublic: false,
    trigger: "explicit",
    asker: Option.some({ memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID }),
    timeZone: "Europe/London",
    postId: Option.some(POST_ID),
    ...overrides,
  };
  const layer = Layer.mergeAll(
    Layer.succeed(CircleAgentNotepadTurn, turn),
    Layer.succeed(CircleAgentWriteLedger, yield* makeCircleAgentWriteLedger(claimed.id)),
  );

  return { turn, layer };
});

const routineRow = (teamId: string, index: number) => ({
  organizationId: REINTERSECT_ORG_ID,
  teamId,
  title: `Digest ${index}`,
  instruction: "Summarise open questions",
  weekdays: [1],
  minuteOfDay: 540,
  timeZone: "Europe/London",
});

const watchRow = (teamId: string, index: number) => ({
  organizationId: REINTERSECT_ORG_ID,
  teamId,
  topic: `Topic ${index}`,
  description: "Anything about the topic",
  terms: ["topic"],
});

const capturedEvents = (name: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const events = yield* posthog.getCapturedEvents;

    return Array.filter(events, ({ event }) => event === name);
  });

describe("CreateRoutine", () => {
  it.effect(
    "sets up a weekly routine in the asker's zone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { turn, layer } = yield* notepadServices("routine-weekly");
        const result = yield* CreateRoutineLive({ ...DIGEST, days: ["monday"] }).pipe(
          Effect.provide(layer),
        );
        const [event] = yield* capturedEvents("circle_agent_routine_created");

        expect(result).toMatchObject({
          scheduled: true,
          schedule: "Mondays at 09:00",
          timeZone: "Europe/London",
        });
        expect(result.firstRun).toContain("26 October 2026");
        expect(
          yield* db.circleAgentRoutine.findUniqueOrThrow({ where: { id: result.routineId } }),
        ).toMatchObject({
          teamId: FRENS_TEAM_ID,
          weekdays: [1],
          monthDay: null,
          minuteOfDay: 540,
          timeZone: "Europe/London",
          status: "active",
          nextRunAt: new Date("2026-10-26T09:00:00.000Z"),
          createdByMemberId: BRUNO_MEMBER_ID,
          sourceTurnId: turn.turnId,
          sourcePostId: POST_ID,
        });
        expect(event?.properties).toMatchObject({
          cadence: "weekly",
          explicit_time_zone: false,
          $insert_id: `circle-agent-routine-created-${result.routineId}`,
        });
        expect(yield* listActions(turn.turnId)).toMatchObject([
          { kind: "routine", status: "succeeded", targetRef: Option.some(result.routineId) },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "uses a zone the asker names for a monthly routine",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { layer } = yield* notepadServices("routine-monthly", { timeZone: null });
        const result = yield* CreateRoutineLive({
          ...DIGEST,
          dayOfMonth: 1,
          timeZone: "Australia/Sydney",
        }).pipe(Effect.provide(layer));
        const [event] = yield* capturedEvents("circle_agent_routine_created");

        expect(result.schedule).toBe("Day 1 of every month at 09:00");
        expect(
          yield* db.circleAgentRoutine.findUniqueOrThrow({ where: { id: result.routineId } }),
        ).toMatchObject({
          weekdays: [],
          monthDay: 1,
          timeZone: "Australia/Sydney",
          nextRunAt: new Date("2026-10-31T22:00:00.000Z"),
        });
        expect(event?.properties).toMatchObject({ cadence: "monthly", explicit_time_zone: true });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses before touching the ledger and never defaults to UTC",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const cases: ReadonlyArray<{
          readonly name: string;
          readonly turn: Partial<NotepadTurn>;
          readonly params: Parameters<typeof CreateRoutineLive>[0];
          readonly message: string;
        }> = [
          {
            name: "no-zone",
            turn: { timeZone: null },
            params: { ...DIGEST, days: ["monday"] },
            message: ASK_FOR_TIME_ZONE_MESSAGE,
          },
          {
            name: "unknown-zone",
            turn: {},
            params: { ...DIGEST, days: ["monday"], timeZone: "Mars/Olympus" },
            message: UNKNOWN_TIME_ZONE_MESSAGE,
          },
          {
            name: "both-days",
            turn: {},
            params: { ...DIGEST, days: ["monday"], dayOfMonth: 1 },
            message: BOTH_DAYS_MESSAGE,
          },
          {
            name: "no-days",
            turn: {},
            params: { ...DIGEST },
            message: NO_DAYS_MESSAGE,
          },
          {
            name: "twice-a-day",
            turn: {},
            params: { ...DIGEST, days: ["monday"], time: "09:00 and 17:00" },
            message: ONE_TIME_A_DAY_MESSAGE,
          },
        ];

        yield* Effect.forEach(cases, ({ name, turn: overrides, params, message }) =>
          Effect.gen(function* () {
            const { turn, layer } = yield* notepadServices(`routine-refusal-${name}`, overrides);
            const refused = yield* Effect.flip(
              CreateRoutineLive(params).pipe(Effect.provide(layer)),
            );

            expect({ name, message: refused.message }).toEqual({ name, message });
            expect(yield* listActions(turn.turnId)).toEqual([]);
          }),
        );

        expect(yield* db.circleAgentRoutine.count({})).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "holds the circle and workspace caps",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.circleAgentRoutine.createMany({
          data: Array.makeBy(CIRCLE_ROUTINE_CAP, (index) => routineRow(FRENS_TEAM_ID, index)),
        });

        const circleFull = yield* notepadServices("routine-cap-circle");
        const circleRefusal = yield* Effect.flip(
          CreateRoutineLive({ ...DIGEST, days: ["monday"] }).pipe(Effect.provide(circleFull.layer)),
        );

        yield* db.circleAgentRoutine.deleteMany({ where: { teamId: FRENS_TEAM_ID } });
        yield* db.circleAgentRoutine.createMany({
          data: Array.makeBy(WORKSPACE_ROUTINE_CAP, (index) =>
            routineRow(ALL_HANDS_TEAM_ID, index),
          ),
        });

        const workspaceFull = yield* notepadServices("routine-cap-workspace");
        const workspaceRefusal = yield* Effect.flip(
          CreateRoutineLive({ ...DIGEST, days: ["monday"] }).pipe(
            Effect.provide(workspaceFull.layer),
          ),
        );

        expect(circleRefusal.message).toBe(CIRCLE_ROUTINE_CAP_MESSAGE);
        expect(workspaceRefusal.message).toBe(WORKSPACE_ROUTINE_CAP_MESSAGE);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "allows two routine changes per turn",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const { turn, layer } = yield* notepadServices("routine-ledger");

        yield* CreateRoutineLive({ ...DIGEST, days: ["monday"] }).pipe(Effect.provide(layer));
        yield* TestClock.adjust("1 millis");
        yield* CreateRoutineLive({ ...DIGEST, days: ["friday"] }).pipe(Effect.provide(layer));

        const refused = yield* Effect.flip(
          CreateRoutineLive({ ...DIGEST, days: ["sunday"] }).pipe(Effect.provide(layer)),
        );

        expect(refused.message).toBe(ROUTINE_LIMIT_MESSAGE);
        expect(yield* listActions(turn.turnId)).toHaveLength(2);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("CancelRoutine", () => {
  it.effect(
    "stops a routine homed here and refuses one from another circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const here = yield* db.circleAgentRoutine.create({
          data: { ...routineRow(FRENS_TEAM_ID, 0), runCount: 4 },
        });
        const elsewhere = yield* db.circleAgentRoutine.create({
          data: routineRow(ALL_HANDS_TEAM_ID, 1),
        });
        const { layer } = yield* notepadServices("routine-cancel");
        const result = yield* CancelRoutineLive({ routineId: here.id }).pipe(Effect.provide(layer));

        const refused = yield* Effect.flip(
          CancelRoutineLive({ routineId: elsewhere.id }).pipe(Effect.provide(layer)),
        );
        const [event] = yield* capturedEvents("circle_agent_routine_cancelled");

        expect(result).toEqual({ cancelled: true, routineId: here.id });
        expect(refused.message).toBe(ROUTINE_NOT_HERE_MESSAGE);
        expect(yield* db.circleAgentRoutine.findMany({ select: { id: true } })).toEqual([
          { id: elsewhere.id },
        ]);
        expect(event?.properties).toMatchObject({ run_count: 4, via: "agent" });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("CreateWatch and CancelWatch", () => {
  it.effect(
    "watches the public chat circles and stops on request",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.team.updateMany({
          where: { orgId: REINTERSECT_ORG_ID },
          data: { visibility: "private" },
        });
        yield* db.team.updateMany({
          where: { id: { in: [FRENS_TEAM_ID, ALL_HANDS_TEAM_ID] } },
          data: { visibility: "public", external: false, kind: "chat" },
        });

        const { turn, layer } = yield* notepadServices("watch-create");
        const created = yield* CreateWatchLive({
          topic: "Pricing page redesign",
          description: "Changes to the pricing page layout or the plans table.",
          terms: ["pricing page", "Pricing Page", "plans table"],
        }).pipe(Effect.provide(layer));

        yield* TestClock.adjust("1 millis");

        const cancelled = yield* CancelWatchLive({ watchId: created.watchId }).pipe(
          Effect.provide(layer),
        );
        const elsewhere = yield* db.circleAgentWatch.create({
          data: watchRow(ALL_HANDS_TEAM_ID, 0),
        });
        const refused = yield* Effect.flip(
          CancelWatchLive({ watchId: elsewhere.id }).pipe(Effect.provide(layer)),
        );
        const [createdEvent] = yield* capturedEvents("circle_agent_watch_created");
        const [cancelledEvent] = yield* capturedEvents("circle_agent_watch_cancelled");

        expect(created).toMatchObject({ watching: true, circleCount: 2 });
        expect(cancelled).toEqual({ cancelled: true, watchId: created.watchId });
        expect(refused.message).toBe(WATCH_NOT_HERE_MESSAGE);
        expect(createdEvent?.properties).toMatchObject({ term_count: 2 });
        expect(cancelledEvent?.properties).toMatchObject({ hit_count: 0, via: "agent" });
        expect(yield* listActions(turn.turnId)).toMatchObject([
          { kind: "watch", toolName: "CreateWatch", status: "succeeded" },
          { kind: "watch", toolName: "CancelWatch", status: "succeeded" },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stores deduplicated terms and holds the circle cap",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const first = yield* notepadServices("watch-terms");
        const created = yield* CreateWatchLive({
          topic: "Deploys",
          description: "Talk about deploy failures.",
          terms: ["deploy", "Deploy", "rollback"],
        }).pipe(Effect.provide(first.layer));

        expect(
          yield* db.circleAgentWatch.findUniqueOrThrow({ where: { id: created.watchId } }),
        ).toMatchObject({ terms: ["deploy", "rollback"], createdByMemberId: BRUNO_MEMBER_ID });

        yield* db.circleAgentWatch.createMany({
          data: Array.makeBy(CIRCLE_WATCH_CAP - 1, (index) => watchRow(FRENS_TEAM_ID, index)),
        });

        const full = yield* notepadServices("watch-cap");
        const refused = yield* Effect.flip(
          CreateWatchLive({
            topic: "One too many",
            description: "Anything.",
            terms: ["anything"],
          }).pipe(Effect.provide(full.layer)),
        );

        expect(refused.message).toBe(CIRCLE_WATCH_CAP_MESSAGE);
        expect(yield* listActions(full.turn.turnId)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
