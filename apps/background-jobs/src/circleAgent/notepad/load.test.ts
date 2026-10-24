import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, TestClock } from "effect";
import {
  instructionNotesFor,
  loadCircleAgentNotepad,
  NOTEPAD_CHAR_BUDGET,
  NOTEPAD_DONE_LIMIT,
  NOTEPAD_NOTE_BUDGET,
} from "./load";

const TEST_TIMEOUT = { timeout: 60_000 };

const NOW = Date.parse("2026-10-22T15:00:00.000Z");

const POST_ID = testPostId(0);

const TestLayer = createAllDbsLayer({ seed: true });

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const daysAgo = (days: number) => new Date(NOW - days * 86_400_000);

const note = (
  id: string,
  data: Partial<Prisma.CircleAgentNoteCreateManyInput> = {},
): Prisma.CircleAgentNoteCreateManyInput => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  audience: "circle",
  teamId: FRENS_TEAM_ID,
  kind: "fact",
  text: `Note ${id}`,
  authorKind: "agent",
  createdAt: minutesAgo(60),
  ...data,
});

const seedNotes = (rows: ReadonlyArray<Prisma.CircleAgentNoteCreateManyInput>) =>
  Effect.flatMap(PrismaService, (db) => db.circleAgentNote.createMany({ data: [...rows] }));

const load = (connected = false) =>
  loadCircleAgentNotepad({
    organizationId: REINTERSECT_ORG_ID,
    circleId: FRENS_TEAM_ID,
    connected,
    asOf: new Date(NOW),
    anchors: { postId: Option.some(POST_ID), memberIds: [FABIA_MEMBER_ID] },
  });

const ids = (notes: ReadonlyArray<{ readonly id: string }>) => Array.map(notes, ({ id }) => id);

describe("loadCircleAgentNotepad", () => {
  it.effect(
    "ranks this conversation, then anchored people, then this circle, then newest",
    () =>
      Effect.gen(function* () {
        yield* seedNotes([
          note("newest", { createdAt: minutesAgo(1) }),
          note("older", { createdAt: minutesAgo(30) }),
          note("about-circle", { anchorTeamId: FRENS_TEAM_ID, createdAt: minutesAgo(90) }),
          note("about-fabia", { anchorMemberId: FABIA_MEMBER_ID, createdAt: minutesAgo(120) }),
          note("about-post", { anchorPostId: POST_ID, createdAt: minutesAgo(240) }),
          note("workspace", { audience: "workspace", teamId: null, createdAt: minutesAgo(10) }),
          note("other-circle", { teamId: ALL_HANDS_TEAM_ID, createdAt: minutesAgo(2) }),
        ]);

        const notepad = yield* load();

        expect(ids(notepad.notes)).toEqual([
          "about-post",
          "about-fabia",
          "about-circle",
          "newest",
          "workspace",
          "older",
        ]);
        expect(notepad.omittedNotes).toBe(0);
        expect(
          Option.map(
            Option.flatMap(Array.get(notepad.notes, 1), ({ anchorMember }) => anchorMember),
            ({ id }) => id,
          ),
        ).toEqual(Option.some(FABIA_MEMBER_ID));
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves workspace notes out of a connected circle",
    () =>
      Effect.gen(function* () {
        yield* seedNotes([
          note("instruction", { kind: "instruction" }),
          note("workspace", { audience: "workspace", teamId: null }),
        ]);

        expect(ids((yield* load(true)).notes)).toEqual(["instruction"]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "drops expired notes and keeps the five most recently done from the last 14 days",
    () =>
      Effect.gen(function* () {
        yield* seedNotes([
          note("expired", { expiresAt: minutesAgo(1) }),
          note("expires-later", { expiresAt: new Date(NOW + 60_000) }),
          note("done-long-ago", { status: "done", doneAt: daysAgo(15) }),
          ...Array.makeBy(7, (index) =>
            note(`done-${index}`, { status: "done", doneAt: daysAgo(index + 1) }),
          ),
        ]);

        const notepad = yield* load();

        expect(ids(notepad.notes)).toEqual(["expires-later"]);
        expect(ids(notepad.recentlyDone)).toEqual(
          Array.makeBy(NOTEPAD_DONE_LIMIT, (index) => `done-${index}`),
        );
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps to the note and character budgets",
    () =>
      Effect.gen(function* () {
        yield* seedNotes(
          Array.makeBy(NOTEPAD_NOTE_BUDGET + 10, (index) =>
            note(`short-${String(index).padStart(2, "0")}`, { createdAt: minutesAgo(index + 1) }),
          ),
        );

        const byCount = yield* load();

        expect(byCount.notes).toHaveLength(NOTEPAD_NOTE_BUDGET);
        expect(byCount.omittedNotes).toBe(10);

        yield* Effect.flatMap(PrismaService, (db) => db.circleAgentNote.deleteMany({}));
        yield* seedNotes(
          Array.makeBy(12, (index) =>
            note(`long-${index}`, { text: "x".repeat(400), createdAt: minutesAgo(index + 1) }),
          ),
        );

        const byLength = yield* load();

        expect(byLength.notes).toHaveLength(NOTEPAD_CHAR_BUDGET / 400);
        expect(byLength.omittedNotes).toBe(2);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "lists only the active routines and watches homed in the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const routine = (teamId: string, title: string) => ({
          organizationId: REINTERSECT_ORG_ID,
          teamId,
          title,
          instruction: "Summarise open questions",
          weekdays: [1],
          minuteOfDay: 540,
          timeZone: "Europe/London",
        });
        const watch = (teamId: string, topic: string) => ({
          organizationId: REINTERSECT_ORG_ID,
          teamId,
          topic,
          description: "Anything about it",
          terms: ["it"],
        });

        yield* db.circleAgentRoutine.createMany({
          data: [
            routine(FRENS_TEAM_ID, "Here"),
            { ...routine(FRENS_TEAM_ID, "Paused"), status: "paused" },
            routine(ALL_HANDS_TEAM_ID, "Elsewhere"),
          ],
        });
        yield* db.circleAgentWatch.createMany({
          data: [watch(FRENS_TEAM_ID, "Here"), watch(ALL_HANDS_TEAM_ID, "Elsewhere")],
        });

        const notepad = yield* load();

        expect(Array.map(notepad.routines, ({ title }) => title)).toEqual(["Here"]);
        expect(Array.map(notepad.watches, ({ topic }) => topic)).toEqual(["Here"]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("instructionNotesFor", () => {
  it.effect(
    "returns the circle's active instructions, oldest first",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* seedNotes([
          note("second", { kind: "instruction", createdAt: minutesAgo(10) }),
          note("first", { kind: "instruction", createdAt: minutesAgo(20) }),
          note("expired", { kind: "instruction", expiresAt: minutesAgo(1) }),
          note("done", { kind: "instruction", status: "done", doneAt: minutesAgo(5) }),
          note("other-circle", { kind: "instruction", teamId: ALL_HANDS_TEAM_ID }),
          note("a-fact", { kind: "fact" }),
        ]);

        expect(ids(yield* instructionNotesFor(FRENS_TEAM_ID))).toEqual(["first", "second"]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
