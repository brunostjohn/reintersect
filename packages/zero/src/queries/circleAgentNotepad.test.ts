import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  CIRCLE_NOTE_ACTIVE_CAP,
  CIRCLE_ROUTINE_CAP,
  CIRCLE_WATCH_CAP,
  WORKSPACE_NOTE_ACTIVE_CAP,
} from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { circleAgentNotepadQueries, proactiveReadQueries } from "#queries/circleAgentNotepad";

const BASE_TIME = Date.UTC(2026, 9, 1, 9);

interface SeedNoteOptions {
  readonly audience: "workspace" | "circle";
  readonly teamId?: string;
  readonly anchorTeamId?: string;
  readonly status?: "active" | "done";
  readonly minute?: number;
  readonly id?: string;
}

const seedNote = Effect.fn("test.seedNote")(function* ({
  audience,
  teamId,
  anchorTeamId,
  status = "active",
  minute = 0,
  id,
}: SeedNoteOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentNote.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      audience,
      teamId,
      anchorTeamId,
      status,
      kind: "fact",
      text: `Note ${minute}`,
      authorKind: "member",
      authorMemberId: BRUNO_MEMBER_ID,
      createdAt: new Date(BASE_TIME + minute * 60_000),
    },
  });
});

interface SeedScheduleOptions {
  readonly teamId: string;
  readonly minute?: number;
}

const seedRoutine = Effect.fn("test.seedRoutine")(function* ({
  teamId,
  minute = 0,
}: SeedScheduleOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentRoutine.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      title: `Digest ${minute}`,
      instruction: "Summarise last week's open questions",
      weekdays: [1],
      minuteOfDay: 540,
      timeZone: "Europe/London",
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: new Date(BASE_TIME + minute * 60_000),
    },
  });
});

const seedWatch = Effect.fn("test.seedWatch")(function* ({
  teamId,
  minute = 0,
}: SeedScheduleOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentWatch.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      topic: `Pricing ${minute}`,
      description: "Anyone discussing a change to pricing",
      terms: ["pricing"],
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: new Date(BASE_TIME + minute * 60_000),
    },
  });
});

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const circleNotes = (ctx: typeof BRUNO_CTX, teamId: string) =>
  runZQL(circleAgentNotepadQueries.circleNotes.fn({ args: { teamId }, ctx }));

describe("circleAgentNotepad.circleNotes", () => {
  it.effect(
    "lists a circle's active notes and the workspace notes anchored to it, newest first",
    () =>
      Effect.gen(function* () {
        const circleNote = yield* seedNote({
          audience: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          minute: 1,
        });
        const anchored = yield* seedNote({
          audience: "workspace",
          anchorTeamId: ALL_HANDS_TEAM_ID,
          minute: 2,
        });

        yield* seedNote({
          audience: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          status: "done",
          minute: 3,
        });
        yield* seedNote({ audience: "circle", teamId: FRENS_TEAM_ID, minute: 4 });
        yield* seedNote({ audience: "workspace", minute: 5 });
        yield* seedNote({ audience: "workspace", anchorTeamId: FRENS_TEAM_ID, minute: 6 });

        const rows = yield* circleNotes(FABIA_CTX, ALL_HANDS_TEAM_ID);

        expect(ids(rows)).toEqual([anchored.id, circleNote.id]);
        expect(rows[1]?.team?.slug).toBe("all-hands");
        expect(rows[1]?.authorMember?.user?.name).toBe("Bruno St John");
        expect(rows[0]?.anchorTeam?.id).toBe(ALL_HANDS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists every note at the circle and workspace caps, and stops there",
    () =>
      Effect.gen(function* () {
        const limit = CIRCLE_NOTE_ACTIVE_CAP + WORKSPACE_NOTE_ACTIVE_CAP;

        yield* Effect.forEach(
          Array.range(1, CIRCLE_NOTE_ACTIVE_CAP),
          (minute) => seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID, minute }),
          { discard: true },
        );
        yield* Effect.forEach(
          Array.range(CIRCLE_NOTE_ACTIVE_CAP + 1, limit + 1),
          (minute) => seedNote({ audience: "workspace", anchorTeamId: ALL_HANDS_TEAM_ID, minute }),
          { discard: true },
        );

        const rows = yield* circleNotes(FABIA_CTX, ALL_HANDS_TEAM_ID);

        expect(rows).toHaveLength(limit);
        expect(rows[0]?.text).toBe(`Note ${limit + 1}`);
        expect(rows.at(-1)?.text).toBe("Note 2");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "shows a circle's notes to nobody outside it",
    () =>
      Effect.gen(function* () {
        yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID });

        expect(yield* circleNotes(FABIA_CTX, BRUNO_TEAM_ID)).toEqual([]);
        expect(yield* circleNotes(BRUNO_CTX, BRUNO_TEAM_ID)).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("circleAgentNotepad.workspaceNotesPage", () => {
  it.effect(
    "pages the workspace notes on createdAt then id in both directions",
    () =>
      Effect.gen(function* () {
        const tiedA = yield* seedNote({
          id: "notetieda0000000000000000",
          audience: "workspace",
          minute: 1,
        });
        const tiedB = yield* seedNote({
          id: "notetiedb0000000000000000",
          audience: "workspace",
          minute: 1,
        });
        const earliest = yield* seedNote({ audience: "workspace" });
        const latest = yield* seedNote({
          audience: "workspace",
          anchorTeamId: ALL_HANDS_TEAM_ID,
          minute: 2,
        });

        const first = yield* runZQL(
          circleAgentNotepadQueries.workspaceNotesPage.fn({
            args: { limit: 2, dir: "forward", start: null },
            ctx: FABIA_CTX,
          }),
        );
        const second = yield* runZQL(
          circleAgentNotepadQueries.workspaceNotesPage.fn({
            args: {
              limit: 2,
              dir: "forward",
              start: { id: tiedA.id, createdAt: tiedA.createdAt.getTime() },
            },
            ctx: FABIA_CTX,
          }),
        );
        const back = yield* runZQL(
          circleAgentNotepadQueries.workspaceNotesPage.fn({
            args: {
              limit: 2,
              dir: "backward",
              start: { id: latest.id, createdAt: latest.createdAt.getTime() },
            },
            ctx: FABIA_CTX,
          }),
        );

        expect(ids(first)).toEqual([earliest.id, tiedA.id]);
        expect(ids(second)).toEqual([tiedB.id, latest.id]);
        expect(ids(back)).toEqual([tiedB.id, tiedA.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists only active workspace notes, anchored or not, and no circle notes",
    () =>
      Effect.gen(function* () {
        const workspace = yield* seedNote({ audience: "workspace" });
        const anchored = yield* seedNote({
          audience: "workspace",
          anchorTeamId: FRENS_TEAM_ID,
          minute: 1,
        });

        yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID, minute: 2 });
        yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID, minute: 3 });
        yield* seedNote({ audience: "workspace", status: "done", minute: 4 });

        const page = (ctx: typeof BRUNO_CTX) =>
          runZQL(
            circleAgentNotepadQueries.workspaceNotesPage.fn({
              args: { limit: 50, dir: "backward", start: null },
              ctx,
            }),
          ).pipe(Effect.map(ids));

        expect(yield* page(FABIA_CTX)).toEqual([anchored.id, workspace.id]);
        expect(yield* page(BRUNO_CTX)).toEqual([anchored.id, workspace.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("circleAgentNotepad.noteRow", () => {
  it.effect(
    "serves one active note the caller can read",
    () =>
      Effect.gen(function* () {
        const readable = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });
        const hidden = yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID });
        const done = yield* seedNote({
          audience: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          status: "done",
        });

        const row = (id: string) =>
          runZQL(circleAgentNotepadQueries.noteRow.fn({ args: { id }, ctx: FABIA_CTX }));

        expect((yield* row(readable.id))?.id).toBe(readable.id);
        expect(yield* row(hidden.id)).toBeUndefined();
        expect(yield* row(done.id)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("circleAgentNotepad routines and watches", () => {
  it.effect(
    "lists a circle's routines and watches up to the cap, oldest first, for its members",
    () =>
      Effect.gen(function* () {
        const routines = yield* Effect.forEach(Array.range(0, CIRCLE_ROUTINE_CAP), (minute) =>
          seedRoutine({ teamId: ALL_HANDS_TEAM_ID, minute }),
        );
        const watches = yield* Effect.forEach(Array.range(0, CIRCLE_WATCH_CAP), (minute) =>
          seedWatch({ teamId: ALL_HANDS_TEAM_ID, minute }),
        );

        const circleRoutines = yield* runZQL(
          circleAgentNotepadQueries.circleRoutines.fn({
            args: { teamId: ALL_HANDS_TEAM_ID },
            ctx: FABIA_CTX,
          }),
        );
        const circleWatches = yield* runZQL(
          circleAgentNotepadQueries.circleWatches.fn({
            args: { teamId: ALL_HANDS_TEAM_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(ids(circleRoutines)).toEqual(ids(Array.take(routines, CIRCLE_ROUTINE_CAP)));
        expect(ids(circleWatches)).toEqual(ids(Array.take(watches, CIRCLE_WATCH_CAP)));
        expect(circleRoutines[0]?.createdByMember?.user?.name).toBe("Bruno St John");
        expect(circleWatches[0]?.team?.slug).toBe("all-hands");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides another circle's routines and watches from non-members",
    () =>
      Effect.gen(function* () {
        const routine = yield* seedRoutine({ teamId: BRUNO_TEAM_ID });
        const watch = yield* seedWatch({ teamId: BRUNO_TEAM_ID });

        const forCircle = (ctx: typeof BRUNO_CTX) =>
          Effect.all({
            routines: runZQL(
              circleAgentNotepadQueries.circleRoutines.fn({ args: { teamId: BRUNO_TEAM_ID }, ctx }),
            ).pipe(Effect.map(ids)),
            watches: runZQL(
              circleAgentNotepadQueries.circleWatches.fn({ args: { teamId: BRUNO_TEAM_ID }, ctx }),
            ).pipe(Effect.map(ids)),
          });

        const fabia = yield* forCircle(FABIA_CTX);
        const bruno = yield* forCircle(BRUNO_CTX);

        expect(fabia).toEqual({ routines: [], watches: [] });
        expect(bruno).toEqual({ routines: [routine.id], watches: [watch.id] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("proactiveReads.mine", () => {
  it.effect(
    "serves only the caller's own grants",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.memberProactiveReadGrant.createMany({
          data: [
            {
              memberId: BRUNO_MEMBER_ID,
              organizationId: REINTERSECT_ORG_ID,
              source: "composio",
              key: "github",
            },
            {
              memberId: BRUNO_MEMBER_ID,
              organizationId: REINTERSECT_ORG_ID,
              source: "mcp",
              key: "linear",
              enabled: false,
            },
            {
              memberId: FABIA_MEMBER_ID,
              organizationId: REINTERSECT_ORG_ID,
              source: "composio",
              key: "notion",
            },
          ],
        });

        const mine = (ctx: typeof BRUNO_CTX) =>
          runZQL(proactiveReadQueries.mine.fn({ args: {}, ctx })).pipe(
            Effect.map((grants) => Array.map(grants, ({ key, enabled }) => ({ key, enabled }))),
          );

        expect(yield* mine(BRUNO_CTX)).toEqual(
          expect.arrayContaining([
            { key: "github", enabled: true },
            { key: "linear", enabled: false },
          ]),
        );
        expect(yield* mine(BRUNO_CTX)).toHaveLength(2);
        expect(yield* mine(FABIA_CTX)).toEqual([{ key: "notion", enabled: true }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
