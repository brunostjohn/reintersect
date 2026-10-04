import type { ReadSandboxFile } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option, Ref, Schedule, Schema } from "effect";
import { loadAssistantTranscriptRows } from "#ai/transcript/index";
import { loadRawValues } from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";

const TEST_LAYER = createAllDbsLayer({ seed: true });

const SESSION_ID = "e294744c-4a83-4b7f-a2d4-7c232ba43925";

const FIXTURE_SUBAGENT_CALL = "toolu_01F29zprcFtGYnUJZHkSZbuD";

class TranscriptBehindError extends Schema.TaggedError<TranscriptBehindError>()(
  "TranscriptBehindError",
  {},
) {}

class SandboxFileMissingError extends Schema.TaggedError<SandboxFileMissingError>()(
  "SandboxFileMissingError",
  { path: Schema.String },
) {}

const NO_SANDBOX_FILES: ReadSandboxFile<SandboxFileMissingError> = (path) =>
  Effect.fail(new SandboxFileMissingError({ path }));

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-5-5",
    },
    select: { id: true },
  });
});

const recorderFor = (conversationId: string) =>
  Effect.gen(function* () {
    return yield* makeHarnessActivityRecorder({
      conversationId,
      assistantMessageId: yield* Ref.make("assistant-1"),
      readSandboxFile: NO_SANDBOX_FILES,
      secrets: [],
    });
  });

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

const subagentOf = (conversationId: string, toolCallId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
      where: { conversationId_toolCallId: { conversationId, toolCallId } },
      select: {
        state: true,
        subagentConversation: {
          select: {
            id: true,
            parentId: true,
            memberId: true,
            organizationId: true,
            conversationType: true,
            title: true,
            modelId: true,
            assistantMessages: { select: { id: true, completedAt: true } },
          },
        },
      },
    });
    const child = Option.fromNullable(task.subagentConversation);

    if (Option.isNone(child)) return { state: task.state, child, texts: [], completed: false };

    const [message] = child.value.assistantMessages;

    if (message === undefined) throw new Error("The subagent conversation has no reply");

    const stored = yield* loadAssistantTranscriptRows({
      conversationId: child.value.id,
      messageId: message.id,
    });

    return {
      state: task.state,
      child,
      parts: stored.message.parts.map(({ type }) => type),
      texts: stored.message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])),
      completed: message.completedAt !== null,
    };
  });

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
      expect(subagent.parts).toStrictEqual(["step-start", "tool-bash", "step-start", "text"]);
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
});
