import type { AgentUIMessageChunk, OpenTurn } from "./harnessTurnTestSupport";
import type { HarnessCredentialHandle } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { COMPACTION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { assistantTranscriptInclude } from "@reintersect/database/agentTranscript/prisma";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import { UserModelCredentialsProvider } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Deferred, Duration, Effect, Layer, Option, Redacted, Ref } from "effect";
import { eventsToModelMessages } from "#ai/eventsToModelMessages";
import { CodingWorkspace } from "#services/codingWorkspace";
import { appendUserMessage } from "./harnessTestFixtures";
import { CONTINUE_PROMPT } from "./harnessTurnInput";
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

const connectedClaudeAccount = (id: string) => ({
  id,
  provider: "AnthropicClaudeCode",
  createdAt: new Date(0),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
});

const TWO_CLAUDE_ACCOUNTS = Layer.succeed(UserModelCredentialsProvider, {
  listAccounts: () =>
    Effect.succeed([connectedClaudeAccount("claude-a"), connectedClaudeAccount("claude-b")]),
  recordUsage: () => Effect.void,
  markLimited: () => Effect.void,
  markRevoked: () => Effect.void,
} as never);

const switchingTurn =
  (prompts: Array<string>, switched: Array<string>): OpenTurn =>
  (options) =>
    Effect.gen(function* () {
      const opened = yield* fixtureTurn({ prompts })(options);
      const current = yield* Ref.make("claude-a");
      const credential = {
        currentAccount: Ref.get(current),
        switchAccount: (accountRowId: string) =>
          Ref.set(current, accountRowId).pipe(
            Effect.zipRight(Effect.sync(() => switched.push(accountRowId))),
            Effect.as({
              accountRowId,
              accessToken: Redacted.make(`token-${accountRowId}`),
              accountId: Option.none(),
            }),
          ),
        markCurrent: () => Effect.void,
      } as unknown as HarnessCredentialHandle;

      return {
        ...opened,
        turn: { ...opened.turn, accountRowId: Option.some("claude-a"), credential },
      };
    });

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

const LATE_STEER = "Also check the logs";

const STEER_WINDOW = Duration.millis(2500);

const queueLateSteer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const eventId = yield* appendUserMessage({
    conversationId: CONVERSATION_ID,
    text: LATE_STEER,
    authorId: FABIA_MEMBER_ID,
  });
  const row = yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      conversationId: CONVERSATION_ID,
      authorId: FABIA_MEMBER_ID,
      kind: "Steer",
      status: "Pending",
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: LATE_STEER }] }],
      },
      position: "a0",
      eventId,
    },
  });

  return row.id;
});

const steerAfterTheAttempt = (queued: Deferred.Deferred<string>) =>
  Layer.succeed(CodingWorkspace, {
    assertTouchedRepositoriesPublished: () =>
      queueLateSteer.pipe(
        Effect.flatMap((rowId) => Deferred.succeed(queued, rowId)),
        Effect.zipRight(Effect.sleep(STEER_WINDOW)),
        Effect.orDie,
      ),
  } as unknown as CodingWorkspace);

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
    "switches to another connected account and continues the same reply when a login is rejected",
    () =>
      Effect.gen(function* () {
        const prompts: Array<string> = [];
        const switched: Array<string> = [];

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: "This will be unauthorized",
        });

        const turn = yield* runTurn({
          kind: "claudeCode",
          openTurn: switchingTurn(prompts, switched),
        }).pipe(Effect.provide(TWO_CLAUDE_ACCOUNTS));

        expect(prompts).toHaveLength(2);
        expect(prompts[1]).toBe(CONTINUE_PROMPT);
        expect(switched).toStrictEqual(["claude-b"]);
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
        expect(errorCard(turn.message)).toMatchObject({
          data: { kind: "account-switched", phase: "recovered" },
        });
        expect(turn.replies).toHaveLength(1);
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
            data: expect.objectContaining({
              kind: "session-start",
              title: "Codex couldn't start its session",
              detail: "Its workspace didn't come up. Try again in a moment.",
            }),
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

  it.live(
    "records a Monitor the agent starts as a Monitor task and captures the wait it held",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({
          conversationId: CONVERSATION_ID,
          text: "Use a monitor to wait for the tick loop",
        });

        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() });
        const tasks = yield* db.memberAgentConversationTask.findMany({
          where: { conversationId: CONVERSATION_ID },
          select: { kind: true, description: true, state: true },
        });
        const waits = (yield* posthog.getCapturedEvents).filter(({ event }) =>
          event.startsWith("agent_turn_wait_"),
        );

        expect(tasks).toStrictEqual([
          { kind: "Monitor", description: "tick loop completion", state: "Completed" },
        ]);
        expect(waits).toMatchObject([
          {
            event: "agent_turn_wait_started",
            properties: { conversation_id: CONVERSATION_ID, hold_kinds: ["monitor"] },
          },
          {
            event: "agent_turn_wait_ended",
            properties: { agent_kind: "claudeCode", reason: "settled", woke: true },
          },
        ]);
        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "stops claiming steers once the agent's attempt has ended",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* seedTurnConversation("claudeCode");
        yield* appendUserMessage({ conversationId: CONVERSATION_ID, text: "Hello" });

        const queued = yield* Deferred.make<string>();
        const turn = yield* runTurn({ kind: "claudeCode", openTurn: fixtureTurn() }).pipe(
          Effect.provide(steerAfterTheAttempt(queued)),
        );
        const rowId = yield* Deferred.await(queued);
        const injected = (yield* posthog.getCapturedEvents).filter(
          ({ event, properties }) =>
            event === "$ai_span" && properties?.$ai_span_name === "steer_injected",
        );

        expect(turn.end).toStrictEqual(Option.some({ _tag: "completed" }));
        expect(injected).toStrictEqual([]);
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
            where: { id: rowId },
            select: { status: true, claimId: true },
          }),
        ).toStrictEqual({ status: "Pending", claimId: null });
      }).pipe(Effect.provide(TurnTestLayer)),
    { timeout: 60_000 },
  );
});
