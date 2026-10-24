import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { Tool } from "ai";
import type { NotepadTurn } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, JSONSchema, Option, Order, Record, type Schema, TestClock } from "effect";
import { circleAgentSourceKey, claimTurn, listActions } from "#circleAgent/turnState";
import { makeCircleAgentWriteLedger } from "#circleAgent/writeLedger";
import {
  makeNotepadTools,
  NOTE_TOOL_NAMES,
  NOTEPAD_TOOL_NAMES,
  NotepadToolkit,
  offeredNotepadToolNames,
} from "./tools";

const TEST_TIMEOUT = { timeout: 60_000 };

const NOW = Date.parse("2026-10-22T15:00:00.000Z");

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const TestLayer = createAllDbsLayer({ seed: true });

const offered = (trigger: CircleAgentTrigger, place: Partial<NotepadTurn> = {}) =>
  offeredNotepadToolNames({ trigger, external: false, connected: false, ...place });

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

interface ToolText {
  readonly description?: string | undefined;
  readonly parametersSchema: Schema.Schema.AnyNoContext;
}

const toolTexts = ({ description, parametersSchema }: ToolText) => [
  ...Array.fromNullable(description),
  JSON.stringify(JSONSchema.make(parametersSchema)),
];

describe("offeredNotepadToolNames", () => {
  it("offers every notepad tool to a person in an ordinary circle", () => {
    expect(offered("explicit")).toEqual(NOTEPAD_TOOL_NAMES);
    expect(offered("implicit")).toEqual(NOTEPAD_TOOL_NAMES);
  });

  it("offers only notes on turns no person started", () => {
    expect(
      Array.map(["checkBack", "proactive", "overlap", "routine", "watch"] as const, (trigger) =>
        offered(trigger),
      ),
    ).toEqual(Array.replicate(NOTE_TOOL_NAMES, 5));
  });

  it("offers only notes in connected and external circles", () => {
    expect(offered("explicit", { connected: true })).toEqual(NOTE_TOOL_NAMES);
    expect(offered("explicit", { external: true })).toEqual(NOTE_TOOL_NAMES);
  });
});

describe("NotepadToolkit", () => {
  it("names seven tools", () => {
    expect(Array.sort(NOTEPAD_TOOL_NAMES, Order.string)).toEqual([
      "CancelRoutine",
      "CancelWatch",
      "CreateRoutine",
      "CreateWatch",
      "NoteDone",
      "NoteUpdate",
      "NoteWrite",
    ]);
    expect(Array.sort(Record.keys(NotepadToolkit.tools), Order.string)).toEqual(
      Array.sort(NOTEPAD_TOOL_NAMES, Order.string),
    );
  });

  it("keeps em and en dashes out of every description", () => {
    const texts = Array.flatMap(Object.values(NotepadToolkit.tools), toolTexts);

    expect(Array.filter(texts, (text) => /[–—]/.test(text))).toEqual([]);
  });
});

describe("makeNotepadTools", () => {
  it.effect(
    "offers the tools for the turn and runs them with the turn's facts and ledger",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const claimed = yield* claimTurn({
          sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "notepad-tools" }),
          organizationId: REINTERSECT_ORG_ID,
          postId: testPostId(0),
          sourceReplyId: "notepad-tools",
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
          trigger: "proactive",
          asker: Option.none(),
          timeZone: null,
          postId: Option.some(testPostId(0)),
        };
        const ledger = yield* makeCircleAgentWriteLedger(claimed.id);
        const unprompted = yield* makeNotepadTools({ turn, ledger });
        const person = yield* makeNotepadTools({
          turn: {
            ...turn,
            trigger: "explicit",
            asker: Option.some({ memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID }),
          },
          ledger,
        });
        const written = yield* callTool(unprompted.tools.NoteWrite, {
          kind: "watching",
          text: "Waiting on the rollback plan",
        });

        expect(unprompted.names).toEqual(NOTE_TOOL_NAMES);
        expect(Array.sort(Record.keys(unprompted.tools), Order.string)).toEqual(
          Array.sort(NOTE_TOOL_NAMES, Order.string),
        );
        expect(person.names).toEqual(NOTEPAD_TOOL_NAMES);
        expect(written).toMatchObject({ written: true });
        expect(
          yield* db.circleAgentNote.findMany({ select: { kind: true, sourceTurnId: true } }),
        ).toEqual([{ kind: "watching", sourceTurnId: claimed.id }]);
        expect(yield* listActions(claimed.id)).toMatchObject([
          { kind: "note", toolName: "NoteWrite", status: "succeeded" },
        ]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
