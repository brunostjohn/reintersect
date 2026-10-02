import type { ActivityTestDatabase, SandboxFilesFixture } from "./activityTestFixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Ref, TestClock } from "effect";
import { loadRawValues, makeActivityTestDatabase, makeSandboxFiles } from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";
import { claudeTaskOutputPath } from "./harnessTaskOutput";

const CONVERSATION_ID = "conversation-1";
const ASSISTANT_MESSAGE_ID = "assistant-1";
const NEXT_SEGMENT_ID = "assistant-2";
const SESSION_ID = "e294744c-4a83-4b7f-a2d4-7c232ba43925";
const SUBAGENT_CALL = "toolu_01F29zprcFtGYnUJZHkSZbuD";
const COMMAND_CALL = "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj";
const COMMAND_OUTPUT = claudeTaskOutputPath({ sessionId: SESSION_ID, taskId: "b92sw9t6q" });
const SECRET = "hello-from-workspace";

interface RecorderFixture {
  readonly database: ActivityTestDatabase;
  readonly sandbox: SandboxFilesFixture;
}

const fixture = (): RecorderFixture => ({
  database: makeActivityTestDatabase(),
  sandbox: makeSandboxFiles(),
});

const recorderFor = ({ sandbox }: RecorderFixture, assistantMessageId?: Ref.Ref<string>) =>
  Effect.gen(function* () {
    return yield* makeHarnessActivityRecorder({
      conversationId: CONVERSATION_ID,
      assistantMessageId: assistantMessageId ?? (yield* Ref.make(ASSISTANT_MESSAGE_ID)),
      readSandboxFile: sandbox.readSandboxFile,
      secrets: [SECRET],
    });
  });

const system = (fields: Record<string, unknown>) => ({
  type: "system",
  session_id: SESSION_ID,
  uuid: "uuid",
  ...fields,
});

const subagentStarted = (toolUseId: string, taskId: string) =>
  system({
    subtype: "task_started",
    task_id: taskId,
    tool_use_id: toolUseId,
    description: "Survey the repository",
    subagent_type: "general-purpose",
    task_type: "local_agent",
  });

const commandStarted = (toolUseId: string, taskId: string) =>
  system({
    subtype: "task_started",
    task_id: taskId,
    tool_use_id: toolUseId,
    description: "Run the dev server",
    task_type: "local_bash",
    is_backgrounded: true,
  });

const progress = (taskId: string, description: string) =>
  system({
    subtype: "task_progress",
    task_id: taskId,
    description,
    usage: { total_tokens: 1, tool_uses: 1, duration_ms: 1 },
  });

const updated = (taskId: string, status: string) =>
  system({ subtype: "task_updated", task_id: taskId, patch: { status } });

const subagentText = (toolUseId: string, id: string, text: string) => ({
  type: "assistant",
  parent_tool_use_id: toolUseId,
  session_id: SESSION_ID,
  task_description: "Survey the repository",
  message: { id, role: "assistant", content: [{ type: "text", text }] },
});

const rowOf = (database: ActivityTestDatabase, toolCallId: string) => {
  const row = database.task(toolCallId);

  if (row === undefined) throw new Error(`No task row for ${toolCallId}`);

  return row;
};

describe("makeHarnessActivityRecorder", () => {
  it.scoped("records the captured turn's subagent and background command", () => {
    const setup = fixture();
    const { database, sandbox } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);
      const rawValues = yield* loadRawValues("claudeActivity");

      yield* Effect.forEach(rawValues, recorder.onRaw, { discard: true });

      const subagent = rowOf(database, SUBAGENT_CALL);
      const command = rowOf(database, COMMAND_CALL);

      expect(database.tasks()).toHaveLength(2);
      expect(command).toMatchObject({
        conversationId: CONVERSATION_ID,
        assistantMessageId: ASSISTANT_MESSAGE_ID,
        kind: "BackgroundCommand",
        description: "Run background tick loop",
        state: "Running",
      });
      expect(subagent).toMatchObject({
        kind: "Subagent",
        description: "List files in cwd",
        state: "Completed",
        finishedAt: new Date(1_790_787_028_603),
        summary: expect.stringContaining("contains 3 entries"),
        activity: 'Running ls -A /reintersect/sandbox; echo "count: $(ls -A …',
      });
      expect(database.partChunks(subagent.id as string)).toStrictEqual([
        {
          taskId: subagent.id,
          cursor: 1,
          parts: [
            { type: "step-start" },
            expect.objectContaining({ type: "tool-bash", state: "output-available" }),
            { type: "step-start" },
            expect.objectContaining({ type: "text" }),
          ],
        },
      ]);

      sandbox.files.set(COMMAND_OUTPUT, "tick 1\n");
      yield* TestClock.adjust("2 seconds");
      sandbox.files.set(COMMAND_OUTPUT, `tick 1\ntick 2 ${SECRET}\n`);
      yield* TestClock.adjust("2 seconds");

      expect(database.outputChunks(command.id as string)).toStrictEqual([
        { taskId: command.id, cursor: 1, stream: "Stdout", content: "tick 1\n" },
        { taskId: command.id, cursor: 2, stream: "Stdout", content: "tick 2 [Redacted]\n" },
      ]);
      expect(rowOf(database, COMMAND_CALL)).toMatchObject({ activity: "tick 2 [Redacted]" });

      sandbox.files.set(COMMAND_OUTPUT, `tick 1\ntick 2 ${SECRET}\ntick 3\n`);
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(rowOf(database, COMMAND_CALL)).toMatchObject({ state: "Cancelled" });
      expect(rowOf(database, SUBAGENT_CALL)).toMatchObject({ state: "Completed" });
      expect(database.outputChunks(command.id as string).at(-1)).toMatchObject({
        cursor: 3,
        content: "tick 3\n",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("records a task that starts after a steer split on the next segment's message", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const assistantMessageId = yield* Ref.make(ASSISTANT_MESSAGE_ID);
      const recorder = yield* recorderFor(setup, assistantMessageId);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* Ref.set(assistantMessageId, NEXT_SEGMENT_ID);
      yield* recorder.onRaw(subagentStarted("toolu_b", "task-b"));

      expect(rowOf(database, "toolu_a")).toMatchObject({
        assistantMessageId: ASSISTANT_MESSAGE_ID,
      });
      expect(rowOf(database, "toolu_b")).toMatchObject({ assistantMessageId: NEXT_SEGMENT_ID });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("writes a task's activity at most once a second and always writes the last", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(progress("task-a", "Reading   the\nREADME"));
      yield* TestClock.adjust("300 millis");
      yield* recorder.onRaw(progress("task-a", "Reading package.json"));
      yield* TestClock.adjust("300 millis");
      yield* recorder.onRaw(progress("task-a", "Searching for tests"));

      expect(database.activityWrites()).toStrictEqual([{ activity: "Reading the README" }]);

      yield* TestClock.adjust("400 millis");

      expect(database.activityWrites()).toStrictEqual([
        { activity: "Reading the README" },
        { activity: "Searching for tests" },
      ]);

      yield* TestClock.adjust("100 millis");
      yield* recorder.onRaw(progress("task-a", "Writing the summary"));
      yield* recorder.onRaw(updated("task-a", "completed"));

      expect(database.activityWrites()).toHaveLength(2);
      expect(rowOf(database, "toolu_a")).toMatchObject({
        state: "Completed",
        activity: "Writing the summary",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("appends subagent parts in cursor order, one batch per flush", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "First."));
      yield* recorder.onRaw(subagentText("toolu_a", "msg_2", "Second."));
      yield* TestClock.adjust("500 millis");
      yield* recorder.onRaw(subagentText("toolu_a", "msg_3", "Third."));
      yield* TestClock.adjust("500 millis");
      yield* TestClock.adjust("500 millis");

      const taskId = rowOf(database, "toolu_a").id as string;
      const texts = database
        .partChunks(taskId)
        .map(({ cursor, parts }) => [
          cursor,
          (parts as ReadonlyArray<{ type: string; text?: string }>).flatMap(({ text }) =>
            text === undefined ? [] : [text],
          ),
        ]);

      expect(texts).toStrictEqual([
        [1, ["First.", "Second."]],
        [2, ["Third."]],
      ]);
      expect(database.calls().filter((call) => call === "partChunk.create")).toHaveLength(2);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("stores a subagent's last parts before its row settles", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "The answer."));
      yield* recorder.onRaw(updated("task-a", "completed"));

      const task = rowOf(database, "toolu_a");

      expect(task).toMatchObject({ state: "Completed" });
      expect(database.partChunks(task.id as string)).toStrictEqual([
        {
          taskId: task.id,
          cursor: 1,
          parts: [{ type: "step-start" }, expect.objectContaining({ text: "The answer." })],
        },
      ]);
      expect(database.calls()).toStrictEqual([
        "task.upsert",
        "partChunk.create",
        "task.updateMany",
      ]);

      yield* TestClock.adjust("500 millis");

      expect(database.calls().filter((call) => call === "partChunk.create")).toHaveLength(1);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("keeps a batch whose insert failed, with its cursor, for the next flush", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "First."));
      database.failing.add("partChunk.create");
      yield* TestClock.adjust("500 millis");

      const taskId = rowOf(database, "toolu_a").id as string;

      expect(database.partChunks(taskId)).toStrictEqual([]);

      database.failing.delete("partChunk.create");
      yield* recorder.onRaw(subagentText("toolu_a", "msg_2", "Second."));
      yield* TestClock.adjust("500 millis");

      expect(
        database
          .partChunks(taskId)
          .map(({ cursor, parts }) => [
            cursor,
            (parts as ReadonlyArray<{ type: string; text?: string }>).flatMap(({ text }) =>
              text === undefined ? [] : [text],
            ),
          ]),
      ).toStrictEqual([[1, ["First.", "Second."]]]);
      expect(database.calls().filter((call) => call === "partChunk.create")).toHaveLength(2);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("strips NUL characters from subagent parts before storing them", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "a\u0000b and a literal \\u0000"));
      yield* TestClock.adjust("500 millis");

      const [chunk] = database.partChunks(rowOf(database, "toolu_a").id as string);

      expect(chunk?.parts).toStrictEqual([
        { type: "step-start" },
        { type: "text", text: "ab and a literal \\u0000", state: "done" },
      ]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("stops polling a background command once it finishes", () => {
    const setup = fixture();
    const { database, sandbox } = setup;
    const path = claudeTaskOutputPath({ sessionId: SESSION_ID, taskId: "task-b" });

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      sandbox.files.set(path, "a\n");
      yield* recorder.onRaw(commandStarted("toolu_b", "task-b"));
      yield* TestClock.adjust("2 seconds");
      sandbox.files.set(path, "a\nb\n");
      yield* recorder.onRaw(
        system({
          subtype: "task_notification",
          task_id: "task-b",
          tool_use_id: "toolu_b",
          status: "failed",
          output_file: path,
          summary: "Background command failed with exit code 1",
        }),
      );

      const reads = sandbox.reads.length;
      const taskId = rowOf(database, "toolu_b").id as string;

      sandbox.files.set(path, "a\nb\nc\n");
      yield* TestClock.adjust("6 seconds");

      expect(sandbox.reads).toHaveLength(reads);
      expect(database.outputChunks(taskId).map(({ content }) => content)).toStrictEqual([
        "a\n",
        "b\n",
      ]);
      expect(rowOf(database, "toolu_b")).toMatchObject({
        state: "Failed",
        summary: "Background command failed with exit code 1",
        activity: "b",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("marks every running harness task lost when the sandbox is gone", () => {
    const setup = fixture();
    const { database, sandbox } = setup;

    database.seedTask({
      id: "earlier",
      conversationId: CONVERSATION_ID,
      toolCallId: "toolu_earlier",
      kind: "Subagent",
      state: "Running",
    });
    database.seedTask({
      id: "command",
      conversationId: CONVERSATION_ID,
      toolCallId: null,
      kind: "Command",
      state: "Running",
    });

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
      yield* recorder.onRaw(commandStarted("toolu_b", "task-b"));
      yield* recorder.reconcile({ sandboxAlive: false });

      expect(sandbox.reads).toStrictEqual([]);
      expect(rowOf(database, "toolu_a")).toMatchObject({ state: "Lost" });
      expect(rowOf(database, "toolu_b")).toMatchObject({ state: "Lost" });
      expect(rowOf(database, "toolu_earlier")).toMatchObject({ state: "Lost" });
      expect(database.tasks().find(({ id }) => id === "command")).toMatchObject({
        state: "Running",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped(
    "cancels unfinished tasks at a normal turn end and keeps a completion it missed",
    () => {
      const setup = fixture();
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* recorderFor(setup);

        yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
        yield* recorder.onRaw(subagentStarted("toolu_c", "task-c"));
        database.failing.add("task.updateMany");
        yield* recorder.onRaw(updated("task-c", "completed"));
        database.failing.delete("task.updateMany");

        expect(rowOf(database, "toolu_c")).toMatchObject({ state: "Running" });

        yield* recorder.reconcile({ sandboxAlive: true });

        expect(rowOf(database, "toolu_a")).toMatchObject({ state: "Cancelled" });
        expect(rowOf(database, "toolu_c")).toMatchObject({ state: "Completed" });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped("never fails the turn when the database is unavailable", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      database.failing.add("task.upsert");

      const failed = yield* recorder.onRaw(subagentStarted("toolu_a", "task-a")).pipe(Effect.exit);

      database.failing.delete("task.upsert");
      yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "Recovered."));
      database.failing.add("partChunk.create");
      yield* TestClock.adjust("500 millis");

      const reconciled = yield* recorder.reconcile({ sandboxAlive: true }).pipe(Effect.exit);

      expect(Exit.isSuccess(failed)).toBe(true);
      expect(Exit.isSuccess(reconciled)).toBe(true);
      expect(rowOf(database, "toolu_a")).toMatchObject({
        kind: "Subagent",
        description: "Survey the repository",
        state: "Cancelled",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("does nothing for unrecognised events or a Codex turn", () => {
    const setup = fixture();
    const { database, sandbox } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);
      const rawValues = yield* loadRawValues("codexTurn");

      yield* Effect.forEach(
        [...rawValues, null, { type: "system", subtype: "init" }, updated("unknown", "completed")],
        recorder.onRaw,
        { discard: true },
      );
      yield* TestClock.adjust("10 seconds");

      expect(database.calls()).toStrictEqual([]);
      expect(sandbox.reads).toStrictEqual([]);
    }).pipe(Effect.provide(database.layer));
  });
});
