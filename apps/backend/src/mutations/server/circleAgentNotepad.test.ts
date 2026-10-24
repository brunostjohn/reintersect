import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { circleAgentNotepadServerMutators } from "#mutations/server/circleAgentNotepad";

const NOTEPAD_EVENTS = [
  "circle_agent_note_deleted",
  "circle_agent_note_edited",
  "circle_agent_routine_cancelled",
  "circle_agent_watch_cancelled",
];

const notepadEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured
    .filter(({ event }) => NOTEPAD_EVENTS.includes(event))
    .map(({ event, properties }) => ({ event, properties }));
});

const seedNote = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentNote.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audience: "circle",
      teamId: ALL_HANDS_TEAM_ID,
      kind: "fact",
      text: "The launch moved to Friday",
      authorKind: "agent",
    },
  });
});

const seedRoutine = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentRoutine.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      title: "Monday digest",
      instruction: "Summarise last week's open questions",
      weekdays: [1],
      minuteOfDay: 540,
      timeZone: "Europe/London",
      runCount: 3,
      createdByMemberId: BRUNO_MEMBER_ID,
    },
  });
});

const seedWatch = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.circleAgentWatch.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      topic: "Pricing changes",
      description: "Anyone discussing a change to pricing",
      terms: ["pricing"],
      hitCount: 2,
      createdByMemberId: BRUNO_MEMBER_ID,
    },
  });
});

describe("[zero.server] circleAgentNotepad.deleteNote", () => {
  it.effect(
    "captures what kind of note was deleted and from where",
    Effect.fn(
      function* () {
        const note = yield* seedNote;

        yield* runMutator(circleAgentNotepadServerMutators.deleteNote, {
          args: { id: note.id, surface: "about_panel" },
          ctx: FABIA_CTX,
        });

        expect(yield* notepadEvents).toMatchObject([
          {
            event: "circle_agent_note_deleted",
            properties: {
              kind: "fact",
              audience: "circle",
              author_kind: "agent",
              note_surface: "about_panel",
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleAgentNotepad.editNote", () => {
  it.effect(
    "captures an edit with its surface, reads a missing surface as the notepad page, and skips an unchanged edit",
    Effect.fn(
      function* () {
        const note = yield* seedNote;

        yield* runMutator(circleAgentNotepadServerMutators.editNote, {
          args: { id: note.id, text: "The launch moved to Monday", surface: "about_panel" },
          ctx: FABIA_CTX,
        });
        yield* runMutator(circleAgentNotepadServerMutators.editNote, {
          args: { id: note.id, text: "The launch moved to Tuesday", surface: "workspace_settings" },
          ctx: FABIA_CTX,
        });
        yield* runMutator(circleAgentNotepadServerMutators.editNote, {
          args: { id: note.id, text: "The launch moved to Tuesday", surface: "about_panel" },
          ctx: FABIA_CTX,
        });

        expect(yield* notepadEvents).toMatchObject([
          {
            event: "circle_agent_note_edited",
            properties: {
              kind: "fact",
              audience: "circle",
              author_kind: "agent",
              note_surface: "about_panel",
            },
          },
          {
            event: "circle_agent_note_edited",
            properties: {
              kind: "fact",
              audience: "circle",
              author_kind: "member",
              note_surface: "workspace_settings",
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleAgentNotepad.cancelRoutine", () => {
  it.effect(
    "captures how many times the routine ran before it was stopped",
    Effect.fn(
      function* () {
        const routine = yield* seedRoutine;

        yield* runMutator(circleAgentNotepadServerMutators.cancelRoutine, {
          args: { id: routine.id, surface: "workspace_settings" },
          ctx: BRUNO_CTX,
        });

        expect(yield* notepadEvents).toMatchObject([
          {
            event: "circle_agent_routine_cancelled",
            properties: { run_count: 3, via: "dashboard" },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing when the member isn't allowed to stop it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const routine = yield* seedRoutine;

        yield* db.teamMember.updateMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
          data: { joinedAt: null },
        });

        const result = yield* runMutator(circleAgentNotepadServerMutators.cancelRoutine, {
          args: { id: routine.id, surface: "about_panel" },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only its creator, circle members and workspace admins can stop this.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.circleAgentRoutine.count({ where: { id: routine.id } })).toBe(1);
        expect(yield* notepadEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] circleAgentNotepad.cancelWatch", () => {
  it.effect(
    "captures how many matches the watch had before it was stopped",
    Effect.fn(
      function* () {
        const watch = yield* seedWatch;

        yield* runMutator(circleAgentNotepadServerMutators.cancelWatch, {
          args: { id: watch.id, surface: "about_panel" },
          ctx: BRUNO_CTX,
        });

        expect(yield* notepadEvents).toMatchObject([
          {
            event: "circle_agent_watch_cancelled",
            properties: { hit_count: 2, via: "dashboard" },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
