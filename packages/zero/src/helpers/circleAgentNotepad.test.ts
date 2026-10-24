import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Order, pipe } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { readableNote, readableRoutine, readableWatch } from "#helpers/circleAgentNotepad";

interface SeedNoteOptions {
  readonly audience: "workspace" | "circle";
  readonly teamId?: string;
}

const seedNote = Effect.fn("test.seedNote")(function* ({ audience, teamId }: SeedNoteOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentNote.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audience,
      teamId,
      kind: "fact",
      text: "The launch moved to Friday",
      authorKind: "agent",
    },
  });
});

const seedSchedules = Effect.fn("test.seedSchedules")(function* (teamId: string) {
  const db = yield* PrismaService;

  const routine = yield* db.circleAgentRoutine.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      title: "Monday digest",
      instruction: "Summarise last week's open questions",
      weekdays: [1],
      minuteOfDay: 540,
      timeZone: "Europe/London",
      createdByMemberId: BRUNO_MEMBER_ID,
    },
  });
  const watch = yield* db.circleAgentWatch.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      topic: "Pricing changes",
      description: "Anyone discussing a change to pricing",
      terms: ["pricing"],
      createdByMemberId: BRUNO_MEMBER_ID,
    },
  });

  return { routineId: routine.id, watchId: watch.id };
});

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  pipe(
    rows,
    Array.map(({ id }) => id),
    Array.sort(Order.string),
  );

const readableNoteIds = (ctx: typeof BRUNO_CTX) =>
  runZQL(readableNote(ctx)(builder.circleAgentNote)).pipe(Effect.map(sortedIds));

const readableScheduleIds = (ctx: typeof BRUNO_CTX) =>
  Effect.all({
    routines: runZQL(readableRoutine(ctx)(builder.circleAgentRoutine)).pipe(Effect.map(sortedIds)),
    watches: runZQL(readableWatch(ctx)(builder.circleAgentWatch)).pipe(Effect.map(sortedIds)),
  });

const peekAllHands = Effect.flatMap(PrismaService, (db) =>
  db.teamMember.updateMany({
    where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
    data: { joinedAt: null },
  }),
);

const deactivateFabia = Effect.flatMap(PrismaService, (db) =>
  db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } }),
);

describe("readableNote", () => {
  it.effect(
    "serves a circle note to joined and peeking members of its circle",
    () =>
      Effect.gen(function* () {
        const note = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([note.id]);

        yield* peekAllHands;

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([note.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides a circle note from members of other circles and from disabled memberships",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const brunoOnly = yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID });
        const allHands = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([allHands.id]);
        expect(yield* readableNoteIds(BRUNO_CTX)).toEqual(sortedIds([brunoOnly, allHands]));

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a workspace note to every member and none from another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const note = yield* seedNote({ audience: "workspace" });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([note.id]);
        expect(yield* readableNoteIds(BRUNO_CTX)).toEqual([note.id]);

        yield* db.circleAgentNote.update({
          where: { id: note.id },
          data: { organizationId: SANDBOX_ORG_ID },
        });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([]);
        expect(yield* readableNoteIds(BRUNO_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides every note from a deactivated member",
    () =>
      Effect.gen(function* () {
        const circle = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });
        const workspace = yield* seedNote({ audience: "workspace" });

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual(sortedIds([circle, workspace]));

        yield* deactivateFabia;

        expect(yield* readableNoteIds(FABIA_CTX)).toEqual([]);
        expect(yield* readableNoteIds(BRUNO_CTX)).toEqual(sortedIds([circle, workspace]));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("readableRoutine and readableWatch", () => {
  it.effect(
    "serve a circle's routines and watches to its members, peeking included",
    () =>
      Effect.gen(function* () {
        const allHands = yield* seedSchedules(ALL_HANDS_TEAM_ID);
        const brunoOnly = yield* seedSchedules(BRUNO_TEAM_ID);

        expect(yield* readableScheduleIds(FABIA_CTX)).toEqual({
          routines: [allHands.routineId],
          watches: [allHands.watchId],
        });
        expect(yield* readableScheduleIds(BRUNO_CTX)).toEqual({
          routines: Array.sort([allHands.routineId, brunoOnly.routineId], Order.string),
          watches: Array.sort([allHands.watchId, brunoOnly.watchId], Order.string),
        });

        yield* peekAllHands;

        expect(yield* readableScheduleIds(FABIA_CTX)).toEqual({
          routines: [allHands.routineId],
          watches: [allHands.watchId],
        });

        yield* deactivateFabia;

        expect(yield* readableScheduleIds(FABIA_CTX)).toEqual({ routines: [], watches: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serve nothing from another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { routineId, watchId } = yield* seedSchedules(ALL_HANDS_TEAM_ID);

        yield* db.circleAgentRoutine.update({
          where: { id: routineId },
          data: { organizationId: SANDBOX_ORG_ID },
        });
        yield* db.circleAgentWatch.update({
          where: { id: watchId },
          data: { organizationId: SANDBOX_ORG_ID },
        });

        expect(yield* readableScheduleIds(BRUNO_CTX)).toEqual({ routines: [], watches: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
