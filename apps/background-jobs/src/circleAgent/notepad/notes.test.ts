import type { Prisma } from "@reintersect/database";
import type { NotepadTurn } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { CIRCLE_NOTE_ACTIVE_CAP, WORKSPACE_NOTE_ACTIVE_CAP } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { circleAgentSourceKey, claimTurn, listActions } from "#circleAgent/turnState";
import { makeCircleAgentWriteLedger } from "#circleAgent/writeLedger";
import { audienceAllPublic } from "./audience";
import { ANCHOR_MEMBER_MESSAGE, ANCHOR_POST_MESSAGE, NO_CONVERSATION_MESSAGE } from "./noteAnchors";
import { NoteDone, NoteDoneLive, NoteUpdateLive } from "./noteChange";
import {
  CIRCLE_NOTE_CAP_MESSAGE,
  NOTE_ALREADY_DONE_MESSAGE,
  NOTE_CHANGE_EMPTY_MESSAGE,
  NOTE_LIMIT_MESSAGE,
  NOTE_NOT_FOUND_MESSAGE,
  PAST_UNTIL_MESSAGE,
  UNREADABLE_UNTIL_MESSAGE,
  WORKSPACE_NOTE_CAP_MESSAGE,
} from "./noteRules";
import { NoteWriteLive } from "./noteWrite";
import {
  CONNECTED_NOTE_KIND_MESSAGE,
  INSTRUCTION_AUDIENCE_MESSAGE,
  INSTRUCTION_TRIGGER_MESSAGE,
  WORKSPACE_AUDIENCE_MESSAGE,
  WORKSPACE_REWRITE_MESSAGE,
} from "./policy";
import { CircleAgentNotepadTurn } from "./types";

const TEST_TIMEOUT = { timeout: 60_000 };

const NOW = Date.parse("2026-10-22T15:00:00.000Z");

const POST_ID = testPostId(0);

const TestLayer = createAllDbsLayer({ seed: true });

const notepadServices = Effect.fn("test.notepadServices")(function* (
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
    visibility: "public",
    external: false,
    connected: false,
    audienceAllPublic: true,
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

const seedNote = (data: Partial<Prisma.CircleAgentNoteUncheckedCreateInput>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleAgentNote.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audience: "circle",
        teamId: FRENS_TEAM_ID,
        kind: "fact",
        text: "The launch moved to Friday",
        authorKind: "agent",
        ...data,
      },
    }),
  );

const capturedNotes = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "circle_agent_note_written");
});

describe("NoteWrite", () => {
  it.effect(
    "writes a circle note with the turn's provenance and captures it for the asker",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { turn, layer } = yield* notepadServices("note-write-circle");
        const result = yield* NoteWriteLive({
          kind: "fact",
          text: "Fabia owns the rollback plan",
          about: { conversation: "this", memberId: FABIA_MEMBER_ID },
        }).pipe(Effect.provide(layer));
        const row = yield* db.circleAgentNote.findUniqueOrThrow({ where: { id: result.noteId } });
        const [event] = yield* capturedNotes;

        expect(result.written).toBe(true);
        expect(row).toMatchObject({
          audience: "circle",
          teamId: FRENS_TEAM_ID,
          kind: "fact",
          status: "active",
          anchorPostId: POST_ID,
          anchorMemberId: FABIA_MEMBER_ID,
          anchorTeamId: null,
          expiresAt: null,
          authorKind: "agent",
          sourceTurnId: turn.turnId,
          sourcePostId: POST_ID,
          requestedByMemberId: BRUNO_MEMBER_ID,
        });
        expect(event).toMatchObject({
          distinctId: BRUNO_USER_ID,
          properties: {
            kind: "fact",
            audience: "circle",
            anchored: true,
            expires: false,
            trigger: "explicit",
            $insert_id: `circle-agent-note-written-${result.noteId}`,
          },
        });
        expect(yield* listActions(turn.turnId)).toMatchObject([
          { kind: "note", status: "succeeded", targetRef: Option.some(result.noteId) },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "writes a workspace note that lasts through the end of a local date",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { layer } = yield* notepadServices("note-write-workspace");
        const result = yield* NoteWriteLive({
          kind: "watching",
          text: "Pricing page redesign is waiting on legal",
          audience: "workspace",
          until: "2026-10-30",
        }).pipe(Effect.provide(layer));

        expect(
          yield* db.circleAgentNote.findUniqueOrThrow({ where: { id: result.noteId } }),
        ).toMatchObject({
          audience: "workspace",
          teamId: null,
          expiresAt: new Date("2026-10-31T00:00:00.000Z"),
        });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "captures an unprompted note for the agent without a person",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { layer } = yield* notepadServices("note-write-unprompted", {
          trigger: "proactive",
          asker: Option.none(),
          timeZone: null,
        });
        const result = yield* NoteWriteLive({
          kind: "hunch",
          text: "The deploy failures look tied to the new cache",
        }).pipe(Effect.provide(layer));
        const [event] = yield* capturedNotes;

        expect(
          yield* db.circleAgentNote.findUniqueOrThrow({ where: { id: result.noteId } }),
        ).toMatchObject({ requestedByMemberId: null, authorKind: "agent" });
        expect(event).toMatchObject({
          distinctId: "reintersect",
          properties: { trigger: "proactive", $process_person_profile: false },
        });
        expect(event?.properties).not.toHaveProperty("user_id");
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses before touching the ledger",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { visibility: "private" },
        });
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        const cases: ReadonlyArray<{
          readonly name: string;
          readonly turn: Partial<NotepadTurn>;
          readonly params: Parameters<typeof NoteWriteLive>[0];
          readonly message: string;
        }> = [
          {
            name: "private-workspace",
            turn: { visibility: "private" },
            params: { kind: "fact", text: "A fact", audience: "workspace" },
            message: WORKSPACE_AUDIENCE_MESSAGE,
          },
          {
            name: "external-workspace",
            turn: { external: true },
            params: { kind: "fact", text: "A fact", audience: "workspace" },
            message: WORKSPACE_AUDIENCE_MESSAGE,
          },
          {
            name: "private-audience-workspace",
            turn: { audienceAllPublic: false },
            params: { kind: "fact", text: "A fact", audience: "workspace" },
            message: WORKSPACE_AUDIENCE_MESSAGE,
          },
          {
            name: "connected-kind",
            turn: { connected: true },
            params: { kind: "fact", text: "A fact" },
            message: CONNECTED_NOTE_KIND_MESSAGE,
          },
          {
            name: "unprompted-instruction",
            turn: { trigger: "proactive", asker: Option.none() },
            params: { kind: "instruction", text: "Answer deploy questions right away" },
            message: INSTRUCTION_TRIGGER_MESSAGE,
          },
          {
            name: "workspace-instruction",
            turn: {},
            params: { kind: "instruction", text: "Answer right away", audience: "workspace" },
            message: INSTRUCTION_AUDIENCE_MESSAGE,
          },
          {
            name: "no-conversation",
            turn: { postId: Option.none() },
            params: { kind: "fact", text: "A fact", about: { conversation: "this" } },
            message: NO_CONVERSATION_MESSAGE,
          },
          {
            name: "private-anchor",
            turn: {},
            params: {
              kind: "fact",
              text: "A fact",
              about: { conversation: ALL_HANDS_DISCUSSION_POST_ID },
            },
            message: ANCHOR_POST_MESSAGE,
          },
          {
            name: "inactive-member",
            turn: {},
            params: { kind: "fact", text: "A fact", about: { memberId: FABIA_MEMBER_ID } },
            message: ANCHOR_MEMBER_MESSAGE,
          },
          {
            name: "past-until",
            turn: {},
            params: { kind: "fact", text: "A fact", until: "2026-10-21T09:00" },
            message: PAST_UNTIL_MESSAGE,
          },
          {
            name: "unreadable-until",
            turn: {},
            params: { kind: "fact", text: "A fact", until: "next Friday" },
            message: UNREADABLE_UNTIL_MESSAGE,
          },
        ];

        yield* Effect.forEach(cases, ({ name, turn: overrides, params, message }) =>
          Effect.gen(function* () {
            const { turn, layer } = yield* notepadServices(`note-refusal-${name}`, overrides);
            const refused = yield* Effect.flip(NoteWriteLive(params).pipe(Effect.provide(layer)));

            expect({ name, message: refused.message }).toEqual({ name, message });
            expect(yield* listActions(turn.turnId)).toEqual([]);
          }),
        );

        expect(yield* db.circleAgentNote.count({})).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a workspace note and a workspace rewrite from a public circle whose audience reaches a private one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.team.update({
          where: { id: FRENS_TEAM_ID },
          data: { visibility: "public", kind: "chat", external: false },
        });
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { visibility: "private" },
        });

        const reachesPrivate = yield* audienceAllPublic({
          organizationId: REINTERSECT_ORG_ID,
          circleIds: [FRENS_TEAM_ID, ALL_HANDS_TEAM_ID],
        });
        const publicOnly = yield* audienceAllPublic({
          organizationId: REINTERSECT_ORG_ID,
          circleIds: [FRENS_TEAM_ID],
        });
        const workspace = yield* seedNote({ audience: "workspace", teamId: null });
        const mixed = yield* notepadServices("note-mixed-audience", {
          audienceAllPublic: reachesPrivate,
        });
        const refusals = yield* Effect.all([
          Effect.flip(
            NoteWriteLive({
              kind: "fact",
              text: "Pricing moves to $25",
              audience: "workspace",
            }).pipe(Effect.provide(mixed.layer)),
          ),
          Effect.flip(
            NoteUpdateLive({ noteId: workspace.id, text: "Pricing moves to $25" }).pipe(
              Effect.provide(mixed.layer),
            ),
          ),
        ]);
        const circleNote = yield* NoteWriteLive({
          kind: "fact",
          text: "Pricing moves to $25",
          audience: "circle",
        }).pipe(Effect.provide(mixed.layer));

        expect(reachesPrivate).toBe(false);
        expect(publicOnly).toBe(true);
        expect(Array.map(refusals, ({ message }) => message)).toEqual([
          WORKSPACE_AUDIENCE_MESSAGE,
          WORKSPACE_REWRITE_MESSAGE,
        ]);
        expect(circleNote.written).toBe(true);
        expect(
          yield* db.circleAgentNote.count({
            where: { audience: "workspace", text: "Pricing moves to $25" },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "points at a conversation in a public circle and keeps instructions in a connected circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { visibility: "public", kind: "chat", external: false },
        });

        const publicCircle = yield* notepadServices("note-public-anchor");
        const connected = yield* notepadServices("note-connected-instruction", {
          connected: true,
        });
        const anchored = yield* NoteWriteLive({
          kind: "followUp",
          text: "Check whether the discussion settled on a date",
          about: { conversation: ALL_HANDS_DISCUSSION_POST_ID },
        }).pipe(Effect.provide(publicCircle.layer));
        const instruction = yield* NoteWriteLive({
          kind: "instruction",
          text: "Answer deploy questions here without waiting",
        }).pipe(Effect.provide(connected.layer));

        expect(
          yield* db.circleAgentNote.findMany({
            where: { id: { in: [anchored.noteId, instruction.noteId] } },
            orderBy: { createdAt: "asc" },
            select: { kind: true, anchorPostId: true, audience: true },
          }),
        ).toEqual(
          expect.arrayContaining([
            { kind: "followUp", anchorPostId: ALL_HANDS_DISCUSSION_POST_ID, audience: "circle" },
            { kind: "instruction", anchorPostId: null, audience: "circle" },
          ]),
        );
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "holds the circle and workspace caps, ignoring expired notes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* db.circleAgentNote.createMany({
          data: Array.makeBy(CIRCLE_NOTE_ACTIVE_CAP, (index) => ({
            organizationId: REINTERSECT_ORG_ID,
            audience: "circle" as const,
            teamId: FRENS_TEAM_ID,
            kind: "fact" as const,
            text: `Circle fact ${index}`,
            authorKind: "agent" as const,
            expiresAt: index === 0 ? new Date(NOW - 1000) : null,
          })),
        });

        const roomLeft = yield* notepadServices("note-cap-room");

        yield* NoteWriteLive({ kind: "fact", text: "One more fits" }).pipe(
          Effect.provide(roomLeft.layer),
        );

        const full = yield* notepadServices("note-cap-full");
        const circleRefusal = yield* Effect.flip(
          NoteWriteLive({ kind: "fact", text: "This one does not" }).pipe(
            Effect.provide(full.layer),
          ),
        );

        yield* db.circleAgentNote.createMany({
          data: Array.makeBy(WORKSPACE_NOTE_ACTIVE_CAP, (index) => ({
            organizationId: REINTERSECT_ORG_ID,
            audience: "workspace" as const,
            kind: "fact" as const,
            text: `Workspace fact ${index}`,
            authorKind: "agent" as const,
          })),
        });

        const workspaceFull = yield* notepadServices("note-cap-workspace");
        const workspaceRefusal = yield* Effect.flip(
          NoteWriteLive({ kind: "fact", text: "No room", audience: "workspace" }).pipe(
            Effect.provide(workspaceFull.layer),
          ),
        );

        expect(circleRefusal.message).toBe(CIRCLE_NOTE_CAP_MESSAGE);
        expect(workspaceRefusal.message).toBe(WORKSPACE_NOTE_CAP_MESSAGE);
        expect(yield* listActions(full.turn.turnId)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "allows three notepad changes per turn and refuses the fourth",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const { turn, layer } = yield* notepadServices("note-ledger-limit");
        const first = yield* NoteWriteLive({ kind: "fact", text: "First" }).pipe(
          Effect.provide(layer),
        );

        yield* TestClock.adjust("1 millis");
        yield* NoteUpdateLive({ noteId: first.noteId, text: "First, revised" }).pipe(
          Effect.provide(layer),
        );
        yield* TestClock.adjust("1 millis");
        yield* NoteDoneLive({ noteId: first.noteId }).pipe(Effect.provide(layer));

        const refused = yield* Effect.flip(
          NoteWriteLive({ kind: "fact", text: "Fourth" }).pipe(Effect.provide(layer)),
        );

        expect(refused.message).toBe(NOTE_LIMIT_MESSAGE);
        expect(yield* listActions(turn.turnId)).toMatchObject([
          { kind: "note", toolName: "NoteWrite", status: "succeeded" },
          { kind: "note", toolName: "NoteUpdate", status: "succeeded" },
          { kind: "note", toolName: NoteDone.name, status: "succeeded" },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("NoteUpdate and NoteDone", () => {
  it.effect(
    "rewrites a note as the agent and marks it done once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const note = yield* seedNote({
          audience: "workspace",
          teamId: null,
          authorKind: "member",
          authorMemberId: FABIA_MEMBER_ID,
        });
        const { layer } = yield* notepadServices("note-update");

        yield* NoteUpdateLive({
          noteId: note.id,
          text: "The launch moved to Monday",
          until: "2026-11-02T09:00",
        }).pipe(Effect.provide(layer));
        yield* NoteDoneLive({ noteId: note.id }).pipe(Effect.provide(layer));

        const again = yield* Effect.flip(
          NoteDoneLive({ noteId: note.id }).pipe(Effect.provide(layer)),
        );

        expect(
          yield* db.circleAgentNote.findUniqueOrThrow({ where: { id: note.id } }),
        ).toMatchObject({
          text: "The launch moved to Monday",
          authorKind: "agent",
          authorMemberId: null,
          editedAt: new Date(NOW),
          expiresAt: new Date("2026-11-02T09:00:00.000Z"),
          status: "done",
          doneAt: new Date(NOW),
        });
        expect(again.message).toBe(NOTE_ALREADY_DONE_MESSAGE);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "only changes notes in this turn's audience",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const otherCircle = yield* seedNote({ teamId: ALL_HANDS_TEAM_ID });
        const workspace = yield* seedNote({ audience: "workspace", teamId: null });
        const instruction = yield* seedNote({ kind: "instruction" });
        const person = yield* notepadServices("note-audience-person");
        const connected = yield* notepadServices("note-audience-connected", { connected: true });
        const unprompted = yield* notepadServices("note-audience-unprompted", {
          trigger: "proactive",
          asker: Option.none(),
        });
        const privateCircle = yield* notepadServices("note-audience-private", {
          visibility: "private",
        });
        const refusals = yield* Effect.all([
          Effect.flip(NoteDoneLive({ noteId: otherCircle.id }).pipe(Effect.provide(person.layer))),
          Effect.flip(NoteDoneLive({ noteId: workspace.id }).pipe(Effect.provide(connected.layer))),
          Effect.flip(NoteUpdateLive({ noteId: workspace.id }).pipe(Effect.provide(person.layer))),
          Effect.flip(
            NoteDoneLive({ noteId: instruction.id }).pipe(Effect.provide(unprompted.layer)),
          ),
          Effect.flip(
            NoteUpdateLive({ noteId: workspace.id, text: "Details from a private circle" }).pipe(
              Effect.provide(privateCircle.layer),
            ),
          ),
        ]);
        const extended = yield* NoteUpdateLive({ noteId: workspace.id, until: "2026-11-30" }).pipe(
          Effect.provide(privateCircle.layer),
        );

        expect(Array.map(refusals, ({ message }) => message)).toEqual([
          NOTE_NOT_FOUND_MESSAGE,
          NOTE_NOT_FOUND_MESSAGE,
          NOTE_CHANGE_EMPTY_MESSAGE,
          INSTRUCTION_TRIGGER_MESSAGE,
          WORKSPACE_REWRITE_MESSAGE,
        ]);
        expect(extended).toEqual({ updated: true, noteId: workspace.id });
        expect(yield* listActions(person.turn.turnId)).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
