import type { AgentUIMessageChunk } from "./harnessTurnTestSupport";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { assistantTranscriptInclude } from "@reintersect/database/agentTranscript/prisma";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Option, Ref } from "effect";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";
import { appendUserMessage } from "./harnessTestFixtures";
import {
  CONVERSATION_ID,
  cursorsForSteps,
  errorCard,
  fixtureTurn,
  partTypes,
  recordStreamChunks,
  runTurn,
  seedTurnConversation,
  stepCursors,
  TURN_CONTEXT,
  TURN_USER,
  TurnTestLayer,
  textOf,
} from "./harnessTurnTestSupport";

const SECRET = "hunter2-workspace-secret";

const loadHistory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: CONVERSATION_ID, parentId: null },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    include: {
      userMessage: {
        include: {
          author: { select: { user: { select: { firstName: true, lastName: true } } } },
          attachments: { orderBy: { position: "asc" }, include: { fileUpload: true } },
        },
      },
      assistantMessage: { include: assistantTranscriptInclude },
      systemEvent: true,
    },
  });

  return yield* eventsToModelMessages({
    chat: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      hasMultipleParticipants: false,
    },
    events,
    user: TURN_USER,
    loadPurpose: "generation",
    codingEnabled: true,
  });
});

describe("streamHarnessTurn", () => {
  it.live(
    "streams a Claude Code turn end to end and keeps the harness's own part names",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");

        const sent = yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: "Please edit files",
        });
        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });

        expect(partTypes(turn.message)).toEqual(
          expect.arrayContaining(["tool-write", "tool-read", "tool-bash", "tool-edit", "text"]),
        );
        expect(turn.message.metadata?.timing?.finishedAt).toBeDefined();
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
        expect(turn.result).toBe("answered");
        expect(turn.stream).toStrictEqual(Option.some("finished"));
        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain(TURN_CONTEXT.text);
        expect(prompts[0]).toContain("Please edit files");
        expect(turn.session).toMatchObject(
          Option.some({ deliveredThrough: sent, contextDigest: TURN_CONTEXT.digest }),
        );

        const history = yield* loadHistory;
        const skipped = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "agent_history_event_skipped",
        );

        expect(history.uiMessages.map(({ role }) => role)).toStrictEqual(["user", "assistant"]);
        expect(skipped).toStrictEqual([]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "streams a Codex turn end to end",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];

        yield* seedTurnConversation("codex");

        const sent = yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });
        const turn = yield* runTurn({ kind: "codex", openTurn: fixtureTurn({ prompts }) });

        expect(textOf(turn.message)).toContain("Hello");
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
        expect(turn.stream).toStrictEqual(Option.some("finished"));
        expect(turn.session).toMatchObject(
          Option.some({ deliveredThrough: sent, contextDigest: TURN_CONTEXT.digest }),
        );
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "publishes a stream cursor before every step it persists",
    () =>
      Effect.gen(function* () {
        const chunks: Array<AgentUIMessageChunk> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Please edit files" });

        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() }).pipe(
          Effect.provide(recordStreamChunks(chunks)),
        );
        const starts = chunks.filter(({ type }) => type === "start-step");

        expect(turn.persistedSteps).toBeGreaterThan(0);
        expect(starts).toHaveLength(turn.persistedSteps);
        expect(stepCursors(chunks)).toStrictEqual(
          cursorsForSteps(turn.message.id, turn.persistedSteps),
        );
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "sends only the new message and no unchanged context on the next turn",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "First message" });
        yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });

        const second = yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: "Second message",
        });
        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn({ prompts }) });

        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toContain("Second message");
        expect(prompts[1]).not.toContain("First message");
        expect(prompts[1]).not.toContain(TURN_CONTEXT.text);
        expect(textOf(turn.message)).toContain("Second message");
        expect(turn.session).toMatchObject(Option.some({ deliveredThrough: second }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "ends a harness-reported failure with its card and still moves the cursor past the input",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("claudeCode");

        const sent = yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: "This will be unauthorized",
        });
        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() });

        expect(errorCard(turn.message)).toMatchObject({
          data: { kind: "provider-credentials", phase: "failed" },
        });
        expect(turn.end).toMatchObject(Option.some({ _tag: "failed" }));
        expect(turn.session).toMatchObject(Option.some({ deliveredThrough: sent }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "ends a turn whose sandbox is gone with its card, marks running tasks lost, and keeps the cursor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedTurnConversation("codex");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });
        yield* db.memberAgentConversationTask.create({
          data: {
            conversationId: CONVERSATION_ID,
            kind: "Subagent",
            description: "Left over from an earlier turn",
            toolCallId: "toolu_leftover",
            startedAt: new Date(),
          },
        });

        const turn = yield* runTurn({
          kind: "codex",
          openTurn: () =>
            Effect.fail(new HarnessSandboxUnavailableError({ message: "The sandbox is gone." })),
        });

        expect(turn.message.parts).toStrictEqual([
          expect.objectContaining({
            type: "data-agentError",
            data: expect.objectContaining({ kind: "internal", detail: "The sandbox is gone." }),
          }),
        ]);
        expect(turn.end).toMatchObject(Option.some({ _tag: "failed" }));
        expect(turn.session).toStrictEqual(Option.none());
        expect(
          yield* db.memberAgentConversationTask.findMany({
            where: { conversationId: CONVERSATION_ID },
            select: { state: true },
          }),
        ).toStrictEqual([{ state: "Lost" }]);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "does not open a turn when nothing new arrived",
    () =>
      Effect.gen(function* () {
        const opened = yield* Ref.make(false);

        yield* seedTurnConversation("claudeCode");

        const turn = yield* runTurn({
          kind: "claudeCode",
          openTurn: (options) =>
            Ref.set(opened, true).pipe(Effect.zipRight(fixtureTurn()(options))),
        });

        expect(yield* Ref.get(opened)).toBe(false);
        expect(errorCard(turn.message)).toMatchObject({ data: { kind: "internal" } });
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "redacts the turn's secrets from everything it persists",
    () =>
      Effect.gen(function* () {
        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: `The password is ${SECRET}`,
        });

        const turn = yield* runTurn({
          kind: "claudeCode",
          openTurn: fixtureTurn({ secrets: [SECRET] }),
        });

        expect(textOf(turn.message)).toContain("The password is [Redacted]");
        expect(JSON.stringify(turn.message)).not.toContain(SECRET);
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "writes the compaction the harness reports as our compaction event and ends without a card",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "/compact" });

        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() });
        const compactions = yield* db.memberAgentConversationSystemEvent.findMany({
          where: { conversationId: CONVERSATION_ID, kind: COMPACTION_SYSTEM_EVENT_KIND },
        });

        expect(compactions).toHaveLength(1);
        expect(compactions[0]?.data).toMatchObject({
          status: "done",
          summary: expect.stringContaining("<summary>"),
          tokensBefore: 17_017,
        });
        expect(errorCard(turn.message)).toBeUndefined();
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "records a subagent as a task row and leaves nothing running once the turn ends",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Run a subagent" });

        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() });
        const tasks = yield* db.memberAgentConversationTask.findMany({
          where: { conversationId: CONVERSATION_ID },
        });

        expect(tasks.map(({ kind }) => kind)).toContain("Subagent");
        expect(tasks.filter(({ state }) => state === "Running")).toStrictEqual([]);
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});
