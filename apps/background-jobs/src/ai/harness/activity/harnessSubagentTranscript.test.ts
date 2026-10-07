import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, Schedule, Schema } from "effect";
import { loadRawValues } from "./activityTestFixtures";
import { harnessRecorderFor, seedHarnessConversation, subagentOf } from "./subagentTestFixtures";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const SESSION_ID = "e294744c-4a83-4b7f-a2d4-7c232ba43925";

const FIXTURE_SUBAGENT_CALL = "toolu_01F29zprcFtGYnUJZHkSZbuD";

class TranscriptBehindError extends Schema.TaggedError<TranscriptBehindError>()(
  "TranscriptBehindError",
  {},
) {}

const seedConversation = seedHarnessConversation("claudeCode");

const recorderFor = (conversationId: string) =>
  harnessRecorderFor({ conversationId, agentKind: "claudeCode" });

const started = (toolUseId: string, taskId: string) => ({
  type: "system",
  subtype: "task_started",
  session_id: SESSION_ID,
  uuid: "uuid",
  task_id: taskId,
  tool_use_id: toolUseId,
  description: "Survey the repository",
  subagent_type: "general-purpose",
  task_type: "local_agent",
});

const completed = (taskId: string) => ({
  type: "system",
  subtype: "task_updated",
  session_id: SESSION_ID,
  uuid: "uuid",
  task_id: taskId,
  patch: { status: "completed" },
});

const said = (toolUseId: string, id: string, text: string) => ({
  type: "assistant",
  parent_tool_use_id: toolUseId,
  session_id: SESSION_ID,
  task_description: "Survey the repository",
  message: { id, role: "assistant", content: [{ type: "text", text }] },
});

const sendMessage = (toolCallId: string, to: string, message: string) => ({
  toolCallId,
  toolName: "SendMessage",
  input: { to, summary: "Follow up", message },
});

const BRIEF = "Check the docs too.";

const BRIEF_CALL = sendMessage("toolu_send", "task-a", BRIEF);

const STOPPED = { success: false, message: "Agent was stopped by the user." };

describe("subagent transcripts", () => {
  it.scoped("writes a subagent into a child conversation of its chat and seals it at the end", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);
      const rawValues = yield* loadRawValues("claudeActivity");

      yield* Effect.forEach(rawValues, recorder.onRaw, { discard: true });

      const subagent = yield* subagentOf(conversationId, FIXTURE_SUBAGENT_CALL);

      expect(subagent.state).toBe("Completed");
      expect(subagent.child).toStrictEqual(
        Option.some({
          id: expect.any(String),
          parentId: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          conversationType: "claudeCode",
          title: "List files in cwd",
          modelId: "claude-opus-5-5",
          assistantMessages: [{ id: expect.any(String), completedAt: expect.any(Date) }],
        }),
      );
      expect(subagent.parts).toStrictEqual([
        "text",
        "step-start",
        "tool-bash",
        "step-start",
        "text",
      ]);
      expect(subagent.harnessAgentId).toBe("a621105fc80f33c9a");
      expect(subagent.first).toStrictEqual(
        mainAgentMessagePart(
          "List the files in the current directory (/reintersect/sandbox) and report how many there are.",
        ),
      );
      expect(subagent.completed).toBe(true);

      yield* recorder.reconcile({ sandboxAlive: true });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scopedLive(
    "keeps adding a running subagent's steps to the same open reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { id: conversationId } = yield* seedConversation;
        const recorder = yield* recorderFor(conversationId);
        const settled = (texts: ReadonlyArray<string>) =>
          subagentOf(conversationId, "toolu_a").pipe(
            Effect.filterOrFail(
              (subagent) => subagent.texts.length === texts.length,
              () => new TranscriptBehindError(),
            ),
            Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 50 }),
          );

        yield* recorder.onRaw(started("toolu_a", "task-a"));
        yield* recorder.onRaw(said("toolu_a", "msg_1", "First."));

        const first = yield* settled(["First."]);

        yield* recorder.onRaw(said("toolu_a", "msg_2", "Second."));

        const second = yield* settled(["First.", "Second."]);
        const children = yield* db.memberAgentConversation.count({
          where: { parentId: conversationId },
        });

        expect(first).toMatchObject({ texts: ["First."], completed: false });
        expect(second).toMatchObject({ texts: ["First.", "Second."], completed: false });
        expect(children).toBe(1);

        yield* recorder.reconcile({ sandboxAlive: true });

        expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
          state: "Cancelled",
          texts: ["First.", "Second."],
          completed: true,
        });
      }).pipe(Effect.provide(TEST_LAYER)),
    30_000,
  );

  it.scoped("continues the same child conversation when a later turn picks the subagent up", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const firstTurn = yield* recorderFor(conversationId);

      yield* firstTurn.onRaw(started("toolu_a", "task-a"));
      yield* firstTurn.onRaw(said("toolu_a", "msg_1", "Before the break."));
      yield* firstTurn.reconcile({ sandboxAlive: true });

      const laterTurn = yield* recorderFor(conversationId);

      yield* laterTurn.onRaw(said("toolu_a", "msg_2", "After the break."));
      yield* laterTurn.onRaw(completed("task-a"));
      yield* laterTurn.reconcile({ sandboxAlive: true });

      const children = yield* db.memberAgentConversation.count({
        where: { parentId: conversationId },
      });

      expect(children).toBe(1);
      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        texts: ["Before the break.", "After the break."],
        completed: true,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("reopens a sealed transcript for parts that arrive after the subagent ended", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* recorder.onRaw(started("toolu_a", "task-a"));
      yield* recorder.onRaw(said("toolu_a", "msg_1", "Stopping here."));
      yield* recorder.onRaw(completed("task-a"));

      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        texts: ["Stopping here."],
        completed: true,
      });

      yield* recorder.onRaw(said("toolu_a", "msg_2", "One last thing."));
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        texts: ["Stopping here.", "One last thing."],
        completed: true,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("strips NUL characters from what the subagent said before storing it", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* recorder.onRaw(started("toolu_a", "task-a"));
      yield* recorder.onRaw(said("toolu_a", "msg_1", "a\u0000b and a literal \\u0000"));
      yield* recorder.onRaw(completed("task-a"));

      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        texts: ["ab and a literal \\u0000"],
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("opens no child conversation for a subagent that never said anything", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* recorder.onRaw(started("toolu_a", "task-a"));
      yield* recorder.onRaw(completed("task-a"));
      yield* recorder.reconcile({ sandboxAlive: true });

      const children = yield* db.memberAgentConversation.count({
        where: { parentId: conversationId },
      });

      expect(children).toBe(0);
      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        state: "Completed",
        child: Option.none(),
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("writes the main agent's message to a running subagent where it lands", () =>
    Effect.gen(function* () {
      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* harnessRecorderFor({
        conversationId,
        agentKind: "claudeCode",
        secrets: ["sk-secret"],
      });

      yield* recorder.onRaw(started("toolu_a", "task-a"));
      yield* recorder.onRaw(said("toolu_a", "msg_1", "Reading the code."));
      yield* recorder.onToolCall(
        sendMessage("toolu_send", "task-a", "Use sk-secret for the tests."),
      );
      yield* recorder.onRaw(said("toolu_a", "msg_1", "Still reading."));
      yield* recorder.onRaw(said("toolu_a", "msg_2", "Tests pass."));
      yield* recorder.onRaw(completed("task-a"));

      expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
        parts: ["step-start", "text", "text", "step-start", "text", "step-start", "text"],
        texts: [
          "Reading the code.",
          "Use [Redacted] for the tests.",
          "Still reading.",
          "Tests pass.",
        ],
        fromMainAgent: ["Use [Redacted] for the tests."],
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped.each([
    {
      outcome: "delivered",
      result: { ...BRIEF_CALL, type: "tool-result" as const, output: { success: true } },
      fromMainAgent: [BRIEF],
    },
    {
      outcome: "refused",
      result: { ...BRIEF_CALL, type: "tool-result" as const, output: STOPPED },
      fromMainAgent: [],
    },
    {
      outcome: "failed",
      result: { ...BRIEF_CALL, type: "tool-error" as const },
      fromMainAgent: [],
    },
  ])(
    "keeps the main agent's message only when the send was $outcome",
    ({ result, fromMainAgent }) =>
      Effect.gen(function* () {
        const { id: conversationId } = yield* seedConversation;
        const recorder = yield* recorderFor(conversationId);

        yield* recorder.onRaw(started("toolu_a", "task-a"));
        yield* recorder.onRaw(said("toolu_a", "msg_1", "Reading the code."));
        yield* recorder.onToolCall(BRIEF_CALL);
        yield* recorder.onToolResult(result);
        yield* recorder.onRaw(said("toolu_a", "msg_2", "Tests pass."));
        yield* recorder.onRaw(completed("task-a"));

        expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
          texts: ["Reading the code.", ...fromMainAgent, "Tests pass."],
          fromMainAgent,
        });
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped(
    "leaves a finished subagent's conversation sealed when a later message is refused",
    () =>
      Effect.gen(function* () {
        const { id: conversationId } = yield* seedConversation;
        const firstTurn = yield* recorderFor(conversationId);

        yield* firstTurn.onRaw(started("toolu_a", "task-a"));
        yield* firstTurn.onRaw(said("toolu_a", "msg_1", "Before."));
        yield* firstTurn.onRaw(completed("task-a"));
        yield* firstTurn.reconcile({ sandboxAlive: true });

        const laterTurn = yield* recorderFor(conversationId);

        yield* laterTurn.onToolCall(BRIEF_CALL);
        yield* laterTurn.onToolResult({ ...BRIEF_CALL, type: "tool-result", output: STOPPED });

        const refused = yield* subagentOf(conversationId, "toolu_a");

        yield* laterTurn.reconcile({ sandboxAlive: true });

        const untouched = {
          state: "Completed",
          texts: ["Before."],
          fromMainAgent: [],
          completed: true,
        };

        expect(refused).toMatchObject(untouched);
        expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject(untouched);
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped.each(["toolu_send", "toolu_a"])(
    "reopens a finished subagent's conversation when a later turn messages it (run tagged %s)",
    (resumedToolUseId) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { id: conversationId } = yield* seedConversation;
        const firstTurn = yield* recorderFor(conversationId);

        yield* firstTurn.onRaw(started("toolu_a", "task-a"));
        yield* firstTurn.onRaw(said("toolu_a", "msg_1", "Before."));
        yield* firstTurn.onRaw(completed("task-a"));
        yield* firstTurn.reconcile({ sandboxAlive: true });

        const laterTurn = yield* recorderFor(conversationId);

        yield* laterTurn.onToolCall(sendMessage("toolu_send", "task-a", "Now check the docs."));
        yield* laterTurn.onRaw(started(resumedToolUseId, "task-a"));

        const resumed = yield* subagentOf(conversationId, "toolu_a");

        yield* laterTurn.onRaw(said(resumedToolUseId, "msg_2", "The docs are fine."));
        yield* laterTurn.onRaw(completed("task-a"));
        yield* laterTurn.reconcile({ sandboxAlive: true });

        const tasks = yield* db.memberAgentConversationTask.count({ where: { conversationId } });
        const children = yield* db.memberAgentConversation.count({
          where: { parentId: conversationId },
        });

        expect(resumed.state).toBe("Running");
        expect(tasks).toBe(1);
        expect(children).toBe(1);
        expect(yield* subagentOf(conversationId, "toolu_a")).toMatchObject({
          state: "Completed",
          harnessAgentId: "task-a",
          texts: ["Before.", "Now check the docs.", "The docs are fine."],
          fromMainAgent: ["Now check the docs."],
          completed: true,
        });
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.scoped("leaves messages to an agent it never recorded out of every transcript", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { id: conversationId } = yield* seedConversation;
      const recorder = yield* recorderFor(conversationId);

      yield* recorder.onToolCall(sendMessage("toolu_send", "researcher", "Hello?"));
      yield* recorder.reconcile({ sandboxAlive: true });

      const tasks = yield* db.memberAgentConversationTask.count({ where: { conversationId } });

      expect(tasks).toBe(0);
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
