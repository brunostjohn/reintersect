import type { ActivityTestDatabase, SandboxFilesFixture } from "./activityTestFixtures";
import { describe, expect, it } from "@effect/vitest";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Ref, TestClock } from "effect";
import {
  ACTIVITY_TEST_TURN,
  loadRawValues,
  makeActivityTestDatabase,
  makeSandboxFiles,
  replayFixture,
} from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";
import { claudeTaskOutputPath } from "./harnessTaskOutput";

const CONVERSATION_ID = "conversation-1";
const ASSISTANT_MESSAGE_ID = "assistant-1";
const NEXT_SEGMENT_ID = "assistant-2";
const SESSION_ID = "e294744c-4a83-4b7f-a2d4-7c232ba43925";
const SUBAGENT_CALL = "toolu_01F29zprcFtGYnUJZHkSZbuD";
const COMMAND_CALL = "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj";
const MONITOR_CALL = "toolu_01NvB7mXq2LkRz4TtYpWc9Hd";
const CODEX_SPAWN_CALL = "exec-7cf3f880-815a-4665-a20b-4de24e6cc78e";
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
      ...ACTIVITY_TEST_TURN,
      conversationId: CONVERSATION_ID,
      assistantMessageId: assistantMessageId ?? (yield* Ref.make(ASSISTANT_MESSAGE_ID)),
      readSandboxFile: sandbox.readSandboxFile,
      secrets: [SECRET],
    });
  });

const codexRecorderFor = ({ sandbox }: RecorderFixture) =>
  Effect.gen(function* () {
    return yield* makeHarnessActivityRecorder({
      ...ACTIVITY_TEST_TURN,
      agentKind: "codex",
      conversationId: CONVERSATION_ID,
      assistantMessageId: yield* Ref.make(ASSISTANT_MESSAGE_ID),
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

const monitorStarted = (toolUseId: string, taskId: string) =>
  system({ ...commandStarted(toolUseId, taskId), description: "Monitor task" });

const notified = (toolUseId: string, taskId: string, status: string) =>
  system({
    subtype: "task_notification",
    task_id: taskId,
    tool_use_id: toolUseId,
    status,
    summary: `${taskId} ${status}`,
  });

const waiting = (tasks: ReadonlyArray<Record<string, string>>) => ({
  type: "reintersect_harness_wait",
  state: "waiting",
  tasks,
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
  it.scoped("records the captured turn's subagent, background command and Monitor", () => {
    const setup = fixture();
    const { database, sandbox } = setup;

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* recorderFor(setup);

      yield* replayFixture(recorder, "claudeActivity");

      const subagent = rowOf(database, SUBAGENT_CALL);
      const command = rowOf(database, COMMAND_CALL);

      expect(database.tasks()).toHaveLength(3);
      expect(rowOf(database, MONITOR_CALL)).toMatchObject({
        kind: "Monitor",
        description: "tick loop completion",
        state: "Completed",
        finishedAt: new Date(1_790_787_068_910),
        summary: "tick 8",
      });
      expect(command).toMatchObject({
        conversationId: CONVERSATION_ID,
        assistantMessageId: ASSISTANT_MESSAGE_ID,
        kind: "BackgroundCommand",
        description: "Run background tick loop",
        state: "Running",
        harnessAgentId: null,
      });
      expect(subagent).toMatchObject({
        kind: "Subagent",
        description: "List files in cwd",
        harnessAgentId: "a621105fc80f33c9a",
        state: "Completed",
        finishedAt: new Date(1_790_787_028_603),
        summary: expect.stringContaining("contains 3 entries"),
        activity: 'Running ls -A /reintersect/sandbox; echo "count: $(ls -A …',
      });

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

      const captured = yield* posthog.getCapturedEvents;

      expect(rowOf(database, COMMAND_CALL)).toMatchObject({ state: "Cancelled" });
      expect(rowOf(database, SUBAGENT_CALL)).toMatchObject({ state: "Completed" });
      expect(rowOf(database, MONITOR_CALL)).toMatchObject({ state: "Completed" });
      expect(database.outputChunks(command.id as string).at(-1)).toMatchObject({
        cursor: 3,
        content: "tick 3\n",
      });
      expect(captured.map(({ event }) => event)).toStrictEqual([
        "agent_turn_wait_started",
        "agent_turn_wait_ended",
      ]);
      expect(captured[1]?.properties).toMatchObject({
        hold_kinds: ["monitor"],
        reason: "settled",
        woke: true,
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("stores a Monitor as its own kind and keeps plain background Bash a command", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onToolCall({
        toolCallId: "toolu_watch",
        toolName: "Monitor",
        input: JSON.stringify({ description: "PR 1948 CI check results", timeout_ms: 1_800_000 }),
      });
      yield* recorder.onToolCall({
        toolCallId: "toolu_blank",
        toolName: "Monitor",
        input: { description: "  ", command: "tail -f build.log" },
      });
      yield* recorder.onToolCall({
        toolCallId: "toolu_server",
        toolName: "bash",
        input: { command: "pnpm dev", run_in_background: true },
      });
      yield* recorder.onRaw({
        type: "assistant",
        parent_tool_use_id: "toolu_agent",
        session_id: SESSION_ID,
        task_description: "Survey the repository",
        message: {
          id: "msg_1",
          content: [
            {
              type: "tool_use",
              id: "toolu_nested",
              name: "Monitor",
              input: { description: "nested build log" },
            },
          ],
        },
      });
      yield* Effect.forEach(
        [
          monitorStarted("toolu_watch", "b-watch"),
          monitorStarted("toolu_blank", "b-blank"),
          monitorStarted("toolu_nested", "b-nested"),
          commandStarted("toolu_server", "b-server"),
        ],
        recorder.onRaw,
        { discard: true },
      );

      expect(rowOf(database, "toolu_watch")).toMatchObject({
        kind: "Monitor",
        description: "PR 1948 CI check results",
      });
      expect(rowOf(database, "toolu_blank")).toMatchObject({
        kind: "Monitor",
        description: "Monitor task",
      });
      expect(rowOf(database, "toolu_nested")).toMatchObject({
        kind: "Monitor",
        description: "nested build log",
      });
      expect(rowOf(database, "toolu_server")).toMatchObject({
        kind: "BackgroundCommand",
        description: "Run the dev server",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("keeps hold tasks running while the turn waits and settles each on its own end", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onToolCall({
        toolCallId: "toolu_watch",
        toolName: "Monitor",
        input: { description: "PR checks" },
      });
      yield* recorder.onRaw(monitorStarted("toolu_watch", "b-watch"));
      yield* recorder.onRaw(subagentStarted("toolu_agent", "a-agent"));
      yield* recorder.onRaw(
        waiting([
          {
            taskId: "b-watch",
            toolUseId: "toolu_watch",
            kind: "monitor",
            description: "PR checks",
          },
          { taskId: "a-agent", toolUseId: "toolu_agent", kind: "agent", description: "Survey" },
        ]),
      );
      yield* TestClock.adjust("95 seconds");

      expect(rowOf(database, "toolu_watch")).toMatchObject({ kind: "Monitor", state: "Running" });
      expect(rowOf(database, "toolu_agent")).toMatchObject({ kind: "Subagent", state: "Running" });

      yield* recorder.onRaw(notified("toolu_watch", "b-watch", "completed"));
      yield* recorder.onRaw(updated("a-agent", "completed"));
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(rowOf(database, "toolu_watch")).toMatchObject({
        state: "Completed",
        summary: "b-watch completed",
      });
      expect(rowOf(database, "toolu_agent")).toMatchObject({ state: "Completed" });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("cancels a Monitor still running when the turn ends", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* recorderFor(setup);

      yield* recorder.onToolCall({ toolCallId: "toolu_watch", toolName: "Monitor", input: {} });
      yield* recorder.onRaw(monitorStarted("toolu_watch", "b-watch"));
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(rowOf(database, "toolu_watch")).toMatchObject({
        kind: "Monitor",
        state: "Cancelled",
        finishedAt: expect.any(Date),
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
      database.failing.add("task.findUnique");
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

  it.scoped(
    "keeps flushing and settles every task when a subagent's conversation won't open",
    () => {
      const setup = fixture();
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* recorderFor(setup);

        yield* recorder.onRaw(subagentStarted("toolu_a", "task-a"));
        yield* recorder.onRaw(subagentStarted("toolu_c", "task-c"));
        database.failingUntagged.add("task.findUnique");
        yield* recorder.onRaw(subagentText("toolu_a", "msg_1", "Looking around."));
        yield* TestClock.adjust("500 millis");
        yield* recorder.onRaw(progress("task-c", "Reading the README"));
        yield* recorder.onRaw(progress("task-c", "Searching for tests"));
        yield* TestClock.adjust("1 second");

        expect(rowOf(database, "toolu_c")).toMatchObject({ activity: "Searching for tests" });

        const reconciled = yield* recorder.reconcile({ sandboxAlive: true }).pipe(Effect.exit);

        expect(Exit.isSuccess(reconciled)).toBe(true);
        expect(rowOf(database, "toolu_a")).toMatchObject({ state: "Cancelled" });
        expect(rowOf(database, "toolu_c")).toMatchObject({ state: "Cancelled" });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped("records a Codex subagent's agent id and runs it again when it is messaged", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* codexRecorderFor(setup);

      yield* replayFixture(recorder, "codexSubagent");

      const finished = database.task(CODEX_SPAWN_CALL);

      yield* recorder.reconcile({ sandboxAlive: true });

      expect(database.tasks()).toHaveLength(1);
      expect(finished).toMatchObject({
        kind: "Subagent",
        description: "Reply with the single word pong. Do not run any tools.",
        harnessAgentId: "01a1121a-ca7e-74d0-95c3-f319b8839475",
        state: "Completed",
        summary: "ping",
        finishedAt: expect.any(Date),
      });
      expect(database.calls().filter((call) => call === "task.findFirst")).toHaveLength(1);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("looks a Codex child it never recorded up once a turn and leaves it alone", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* codexRecorderFor(setup);
      const child = { parentToolCallId: "exec-send", childThreadId: "thread-1" };

      yield* recorder.onRaw({ type: "reintersect_codex_child_status", ...child, status: "idle" });
      yield* recorder.onRaw({
        type: "reintersect_codex_child",
        ...child,
        method: "turn/started",
        params: { threadId: "thread-1", turn: { id: "turn-1" } },
      });
      yield* recorder.onRaw({ type: "reintersect_codex_child_status", ...child, status: "active" });

      expect(database.calls()).toStrictEqual(["task.findFirst"]);
      expect(database.tasks()).toStrictEqual([]);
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
