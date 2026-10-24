import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Schema } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  rowCtid,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import {
  circleAgentNotepadClientMutators,
  EditNoteArgsSchema,
} from "#mutations/circleAgentNotepad";

const BRUNO_RE_CTX = {
  memberId: BRUNO_RE_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_RE_USER_ID,
};

const NOT_CANCELLABLE = new NotAllowedException({
  message: "Only its creator, circle members and workspace admins can stop this.",
});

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

interface SeedScheduleOptions {
  readonly teamId: string;
  readonly createdByMemberId: string;
}

const seedRoutine = Effect.fn("test.seedRoutine")(function* ({
  teamId,
  createdByMemberId,
}: SeedScheduleOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentRoutine.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      title: "Monday digest",
      instruction: "Summarise last week's open questions",
      weekdays: [1],
      minuteOfDay: 540,
      timeZone: "Europe/London",
      createdByMemberId,
    },
  });
});

const seedWatch = Effect.fn("test.seedWatch")(function* ({
  teamId,
  createdByMemberId,
}: SeedScheduleOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentWatch.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      topic: "Pricing changes",
      description: "Anyone discussing a change to pricing",
      terms: ["pricing"],
      createdByMemberId,
    },
  });
});

const findNote = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.circleAgentNote.findUnique({ where: { id } }));

const routineExists = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.circleAgentRoutine.count({ where: { id } })).pipe(
    Effect.map((count) => count === 1),
  );

const watchExists = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.circleAgentWatch.count({ where: { id } })).pipe(
    Effect.map((count) => count === 1),
  );

const updateFabiaInAllHands = (data: { readonly joinedAt?: null; readonly role?: "admin" }) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.updateMany({
      where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
      data,
    }),
  );

const cancelRoutine = (id: string, ctx: typeof BRUNO_CTX) =>
  runMutator(circleAgentNotepadClientMutators.cancelRoutine, {
    args: { id, surface: "about_panel" },
    ctx,
  }).pipe(Effect.exit);

const editNoteAsFabia = Effect.fn("test.editNoteAsFabia")(function* (id: string, text: string) {
  const args = yield* Schema.decodeUnknown(EditNoteArgsSchema)({
    id,
    text,
    surface: "circle_settings",
  });

  return yield* runTransaction(
    circleAgentNotepadClientMutators.editNote.effect({ args, ctx: FABIA_CTX }),
  );
});

describe("[zero.client] circleAgentNotepad.deleteNote", () => {
  it.effect(
    "deletes a note the caller can read and returns what the note was",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });

        const result = yield* runTransaction(
          circleAgentNotepadClientMutators.deleteNote.effect({
            args: { id: note.id, surface: "circle_settings" },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({
          id: note.id,
          audience: "circle",
          kind: "fact",
          authorKind: "agent",
          teamId: ALL_HANDS_TEAM_ID,
          anchorTeamId: null,
        });
        expect(yield* findNote(note.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a peeking member delete a circle note they can read",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });

        yield* updateFabiaInAllHands({ joinedAt: null });
        yield* runMutator(circleAgentNotepadClientMutators.deleteNote, {
          args: { id: note.id, surface: "circle_settings" },
          ctx: FABIA_CTX,
        });

        expect(yield* findNote(note.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a note in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID });

        const result = yield* runMutator(circleAgentNotepadClientMutators.deleteNote, {
          args: { id: note.id, surface: "workspace_settings" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That note isn't available." })),
        );
        expect(yield* findNote(note.id)).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleAgentNotepad.editNote", () => {
  it.effect(
    "rewrites the text and credits the member who edited it",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "workspace" });

        const result = yield* editNoteAsFabia(note.id, "  The launch moved to Monday  ");
        const edited = yield* findNote(note.id);

        expect(result).toStrictEqual({
          id: note.id,
          audience: "workspace",
          kind: "fact",
          authorKind: "agent",
          teamId: null,
          anchorTeamId: null,
          changed: true,
        });
        expect(edited).toMatchObject({
          text: "The launch moved to Monday",
          authorKind: "member",
          authorMemberId: FABIA_MEMBER_ID,
        });
        expect(edited?.editedAt).toBeInstanceOf(Date);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing when the text is unchanged",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "circle", teamId: ALL_HANDS_TEAM_ID });
        const before = yield* rowCtid("CircleAgentNote", note.id);

        const result = yield* editNoteAsFabia(note.id, ` ${note.text} `);

        expect(result).toStrictEqual({
          id: note.id,
          audience: "circle",
          kind: "fact",
          authorKind: "agent",
          teamId: ALL_HANDS_TEAM_ID,
          anchorTeamId: null,
          changed: false,
        });
        expect(yield* rowCtid("CircleAgentNote", note.id)).toBe(before);
        expect(yield* findNote(note.id)).toMatchObject({ authorKind: "agent", editedAt: null });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a note the caller can't read",
    Effect.fn(
      function* () {
        const note = yield* seedNote({ audience: "circle", teamId: BRUNO_TEAM_ID });

        const result = yield* runMutator(circleAgentNotepadClientMutators.editNote, {
          args: { id: note.id, text: "Something else", surface: "circle_settings" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That note isn't available." })),
        );
        expect(yield* findNote(note.id)).toMatchObject({ text: note.text });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleAgentNotepad.cancelRoutine", () => {
  it.effect(
    "lets the creator stop a routine after leaving its circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const routine = yield* seedRoutine({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: FABIA_MEMBER_ID,
        });

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { disabled: true },
        });

        const result = yield* runTransaction(
          circleAgentNotepadClientMutators.cancelRoutine.effect({
            args: { id: routine.id, surface: "about_panel" },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({
          id: routine.id,
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: FABIA_MEMBER_ID,
        });
        expect(yield* routineExists(routine.id)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets any joined member of the circle stop it",
    Effect.fn(
      function* () {
        const routine = yield* seedRoutine({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        const result = yield* cancelRoutine(routine.id, FABIA_CTX);

        expect(Exit.isSuccess(result)).toBe(true);
        expect(yield* routineExists(routine.id)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a circle admin stop it while only peeking",
    Effect.fn(
      function* () {
        const routine = yield* seedRoutine({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        yield* updateFabiaInAllHands({ joinedAt: null, role: "admin" });

        const result = yield* cancelRoutine(routine.id, FABIA_CTX);

        expect(Exit.isSuccess(result)).toBe(true);
        expect(yield* routineExists(routine.id)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a workspace admin outside the circle stop it",
    Effect.fn(
      function* () {
        const routine = yield* seedRoutine({
          teamId: FABIA_TEAM_ID,
          createdByMemberId: FABIA_MEMBER_ID,
        });

        const result = yield* cancelRoutine(routine.id, BRUNO_RE_CTX);

        expect(Exit.isSuccess(result)).toBe(true);
        expect(yield* routineExists(routine.id)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a peeking member and a member outside the circle",
    Effect.fn(
      function* () {
        const peeked = yield* seedRoutine({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });
        const elsewhere = yield* seedRoutine({
          teamId: BRUNO_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        yield* updateFabiaInAllHands({ joinedAt: null });

        expect(yield* cancelRoutine(peeked.id, FABIA_CTX)).toStrictEqual(
          Exit.fail(NOT_CANCELLABLE),
        );
        expect(yield* cancelRoutine(elsewhere.id, FABIA_CTX)).toStrictEqual(
          Exit.fail(NOT_CANCELLABLE),
        );
        expect(yield* routineExists(peeked.id)).toBe(true);
        expect(yield* routineExists(elsewhere.id)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a routine from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const routine = yield* seedRoutine({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        yield* db.circleAgentRoutine.update({
          where: { id: routine.id },
          data: { organizationId: SANDBOX_ORG_ID },
        });

        expect(yield* cancelRoutine(routine.id, BRUNO_CTX)).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That routine isn't available." })),
        );
        expect(yield* routineExists(routine.id)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleAgentNotepad.cancelWatch", () => {
  const cancelWatch = (id: string, ctx: typeof BRUNO_CTX) =>
    runMutator(circleAgentNotepadClientMutators.cancelWatch, {
      args: { id, surface: "about_panel" },
      ctx,
    }).pipe(Effect.exit);

  it.effect(
    "lets a joined member stop a watch",
    Effect.fn(
      function* () {
        const watch = yield* seedWatch({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        const result = yield* runTransaction(
          circleAgentNotepadClientMutators.cancelWatch.effect({
            args: { id: watch.id, surface: "about_panel" },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({
          id: watch.id,
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* watchExists(watch.id)).toBe(false);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a peeking member",
    Effect.fn(
      function* () {
        const watch = yield* seedWatch({
          teamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: BRUNO_MEMBER_ID,
        });

        yield* updateFabiaInAllHands({ joinedAt: null });

        expect(yield* cancelWatch(watch.id, FABIA_CTX)).toStrictEqual(Exit.fail(NOT_CANCELLABLE));
        expect(yield* watchExists(watch.id)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
