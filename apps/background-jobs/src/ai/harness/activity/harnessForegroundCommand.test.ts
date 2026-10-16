import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { HarnessToolCall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Ref } from "effect";
import {
  ACTIVITY_TEST_TURN,
  makeActivityTestDatabase,
  makeSandboxFiles,
} from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";
import { claudeTaskOutputPath } from "./harnessTaskOutput";

const SECRET = "workspace-test-secret";

const WAIT_CALL = {
  toolCallId: "wait-1",
  toolName: "bash",
  input: JSON.stringify({ command: "/bin/bash -lc 'gh pr checks 42 --watch'" }),
} satisfies HarnessToolCall;

const fixture = (agentKind: HarnessKind = "codex") => {
  const database = makeActivityTestDatabase();
  const sandbox = makeSandboxFiles();
  const recorder = Effect.gen(function* () {
    return yield* makeHarnessActivityRecorder({
      ...ACTIVITY_TEST_TURN,
      agentKind,
      conversationId: "conversation-1",
      assistantMessageId: yield* Ref.make("assistant-1"),
      readSandboxFile: sandbox.readSandboxFile,
      secrets: [SECRET],
    });
  });

  return { database, sandbox, recorder };
};

const started = {
  type: "system",
  subtype: "task_started",
  session_id: "session-1",
  task_id: "background-1",
  tool_use_id: WAIT_CALL.toolCallId,
  description: "Watch checks in the background",
  task_type: "local_bash",
  is_backgrounded: true,
};

const notified = {
  ...started,
  subtype: "task_notification",
  status: "completed",
  summary: "Checks passed",
};

describe("foreground native commands", () => {
  it.scoped.each([
    {
      agentKind: "codex",
      toolName: "bash",
      input: WAIT_CALL.input,
      description: "gh pr checks 42 --watch",
    },
    {
      agentKind: "claudeCode",
      toolName: "bash",
      input: { command: "gh run watch 42", description: "Watch CI" },
      description: "Watch CI",
    },
    {
      agentKind: "claudeCode",
      toolName: "bash",
      input: JSON.stringify({ command: "sleep 10", description: " \t" }),
      description: "sleep 10",
    },
    {
      agentKind: "codex",
      toolName: "bash",
      input: { command: "while true; do gh pr checks 42; sleep 10; done" },
      description: "while true; do gh pr checks 42; sleep 10; done",
    },
  ] as const)(
    "persists a running $agentKind $toolName wait",
    ({ agentKind, toolName, input, description }) => {
      const setup = fixture(agentKind);
      const { database, sandbox } = setup;

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;
        const call = { ...WAIT_CALL, toolName, input };

        yield* recorder.onToolCall(call);
        yield* recorder.onToolCall(call);

        expect(database.tasks()).toHaveLength(1);
        expect(database.task(call.toolCallId)).toMatchObject({
          kind: "Monitor",
          state: "Running",
          conversationId: "conversation-1",
          assistantMessageId: "assistant-1",
          toolCallId: call.toolCallId,
          description,
          startedAt: expect.any(Date),
          finishedAt: null,
        });
        expect(database.calls()).toEqual(["task.upsert"]);
        expect(sandbox.reads).toEqual([]);
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped.each([
    {
      label: "Codex success",
      result: {
        type: "tool-result",
        output: { status: "completed", exitCode: 0, output: "Checks passed\n" },
      },
      state: "Completed",
      summary: "Checks passed",
    },
    {
      label: "Codex nonzero exit",
      result: {
        type: "tool-result",
        output: { status: "completed", exitCode: 1, output: "Checks failed\n" },
      },
      state: "Failed",
      summary: "Checks failed",
    },
    {
      label: "Codex failure status",
      result: {
        type: "tool-result",
        output: { status: "failed", exitCode: null, output: "Could not start" },
      },
      state: "Failed",
      summary: "Could not start",
    },
    {
      label: "Codex interruption",
      result: {
        type: "tool-result",
        output: { status: "interrupted", exitCode: 130, output: "Stopped" },
      },
      state: "Cancelled",
      summary: "Stopped",
    },
    {
      label: "Claude success with stderr",
      result: {
        type: "tool-result",
        output: { stdout: "Checks passed", stderr: "Warning", interrupted: false },
      },
      state: "Completed",
      summary: "Warning",
    },
    {
      label: "Codex failed status after SIGINT",
      result: {
        type: "tool-result",
        output: { status: "failed", exitCode: 130, output: "Stopped" },
      },
      state: "Cancelled",
      summary: "Stopped",
    },
    {
      label: "Codex failed status after SIGTERM",
      result: {
        type: "tool-result",
        output: { status: "failed", exitCode: 143, output: "Stopped" },
      },
      state: "Cancelled",
      summary: "Stopped",
    },
    {
      label: "Claude interruption",
      result: { type: "tool-result", output: { stdout: "Stopped", stderr: "", interrupted: true } },
      state: "Cancelled",
      summary: "Stopped",
    },
    {
      label: "Claude tool error",
      result: { type: "tool-error", error: new Error("Could not watch checks") },
      state: "Failed",
      summary: "Could not watch checks",
    },
    {
      label: "interrupted tool error",
      result: { type: "tool-error", output: { stdout: "Stopped", stderr: "", interrupted: true } },
      state: "Cancelled",
      summary: "Stopped",
    },
    {
      label: "string tool error",
      result: { type: "tool-error", output: "Watch failed" },
      state: "Failed",
      summary: "Watch failed",
    },
    {
      label: "silent success",
      result: { type: "tool-result", output: { stdout: "", stderr: "", interrupted: false } },
      state: "Completed",
      summary: null,
    },
  ] as const)("finishes $label once", ({ result, state, summary }) => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* setup.recorder;

      yield* recorder.onToolCall(WAIT_CALL);
      yield* recorder.onToolResult({ ...WAIT_CALL, ...result });

      const chunks = database.outputChunks("task-1");
      const calls = database.calls();

      yield* recorder.onToolResult({ ...WAIT_CALL, ...result });
      yield* recorder.onToolCall(WAIT_CALL);
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(database.tasks()).toHaveLength(1);
      expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
        state,
        summary,
        finishedAt: expect.any(Date),
      });
      expect(database.outputChunks("task-1")).toEqual(chunks);
      expect(database.calls()).toEqual([...calls, "task.updateMany"]);
      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("keeps preliminary and in-progress results running until the final result", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;

      yield* recorder.onToolCall(WAIT_CALL);
      yield* recorder.onToolResult({
        ...WAIT_CALL,
        type: "tool-error",
        preliminary: true,
        error: "Partial error",
      });
      yield* recorder.onToolResult({
        ...WAIT_CALL,
        type: "tool-result",
        preliminary: true,
        output: { status: "completed", exitCode: 0, output: "Partial" },
      });
      yield* recorder.onToolResult({
        ...WAIT_CALL,
        type: "tool-result",
        output: { status: "inProgress", exitCode: null, output: "Checking" },
      });

      expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
        state: "Running",
        finishedAt: null,
        summary: null,
      });
      expect(database.outputChunks("task-1")).toEqual([]);

      yield* recorder.onToolResult({
        ...WAIT_CALL,
        type: "tool-result",
        output: { status: "completed", exitCode: 0, output: "Checks passed\n" },
      });

      expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
        state: "Completed",
        activity: "Checks passed",
        summary: "Checks passed",
      });
      expect(database.outputChunks("task-1")).toEqual([
        { taskId: "task-1", cursor: 1, stream: "Stdout", content: "Checks passed\n" },
      ]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped.each([
    { input: { command: "cat README.md" } },
    { input: JSON.stringify({ command: "/bin/bash -lc 'ls src'" }) },
    { input: { command: "rg 'TODO' src" } },
    { input: { command: "" } },
    { input: { command: " \t" } },
    {
      input: {
        command: "custom-reader",
        commandActions: [{ type: "read", command: "custom-reader", path: "README.md" }],
      },
    },
    { input: "not JSON" },
    { input: { description: "Watch CI" } },
    { input: null },
    { input: { command: 42 } },
    { toolName: "ReadFile", input: { command: "sleep 10" } },
    { toolName: "RunCommand", input: { command: "sleep 10" } },
  ])("does not record a read or invalid command: $input", (fields) => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;
      const call = { ...WAIT_CALL, ...fields };

      yield* recorder.onToolCall(call);
      yield* recorder.onToolResult({
        ...call,
        type: "tool-result",
        output: { status: "completed", exitCode: 0 },
      });

      expect(database.tasks()).toEqual([]);
      expect(database.calls()).toEqual([]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped.each([
    "pnpm test",
    "git status",
    "gh pr checks 42",
    "echo 'gh pr checks --watch'",
    "gh pr checks --watch=false",
    "cat README.md && pnpm build",
  ])("tracks %s as Command, not Monitor", (command) => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;
      const call = { ...WAIT_CALL, input: { command } };

      yield* recorder.onToolCall(call);

      expect(database.task(call.toolCallId)).toMatchObject({
        kind: "Command",
        state: "Running",
        description: command,
        commandId: null,
      });

      yield* recorder.onToolResult({
        ...call,
        type: "tool-result",
        output: { status: "completed", exitCode: 0, output: "Done\n" },
      });
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(database.tasks()).toHaveLength(1);
      expect(database.task(call.toolCallId)).toMatchObject({
        kind: "Command",
        state: "Completed",
        summary: "Done",
      });
      expect(database.outputChunks("task-1")).toEqual([
        { taskId: "task-1", cursor: 1, stream: "Stdout", content: "Done\n" },
      ]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped.each(["Completed", "Failed", "Cancelled", "Lost"] as const)(
    "settles a generic command as %s",
    (state) => {
      const setup = fixture("claudeCode");
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;
        const call = { ...WAIT_CALL, input: { command: "pnpm build" } };

        yield* recorder.onToolCall(call);

        if (state === "Completed" || state === "Failed") {
          yield* recorder.onToolResult({
            ...call,
            type: state === "Failed" ? "tool-error" : "tool-result",
            output: { stdout: "Build output", stderr: "", interrupted: false },
          });
        }

        yield* recorder.reconcile({ sandboxAlive: state !== "Lost" });

        expect(database.task(call.toolCallId)).toMatchObject({
          kind: "Command",
          state,
          finishedAt: expect.any(Date),
        });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped.each(["bash", "RunCommand"])(
    "leaves %s background lifecycles to raw events",
    (toolName) => {
      const setup = fixture("claudeCode");
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;
        const call = {
          ...WAIT_CALL,
          toolName,
          input: JSON.stringify({ command: "gh pr checks 42 --watch", run_in_background: true }),
        };

        yield* recorder.onToolCall(call);

        expect(database.tasks()).toEqual([]);

        yield* recorder.onRaw(started);
        yield* recorder.onRaw(started);
        yield* recorder.onToolResult({
          ...call,
          type: "tool-result",
          output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "background-1" },
        });

        expect(database.tasks()).toHaveLength(1);
        expect(database.task(call.toolCallId)).toMatchObject({
          kind: "BackgroundCommand",
          state: "Running",
          finishedAt: null,
        });

        yield* recorder.onRaw(notified);

        expect(database.task(call.toolCallId)).toMatchObject({
          kind: "BackgroundCommand",
          state: "Completed",
          summary: "Checks passed",
        });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped(
    "adopts raw background lifecycle and output without duplicating or finishing the task",
    () => {
      const setup = fixture("claudeCode");
      const { database, sandbox } = setup;
      const path = claudeTaskOutputPath({ sessionId: "session-1", taskId: "background-1" });

      sandbox.files.set(path, "Checking\n");

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;

        yield* recorder.onToolCall(WAIT_CALL);
        yield* recorder.onRaw(started);
        yield* recorder.onRaw(started);
        yield* recorder.onToolResult({
          ...WAIT_CALL,
          type: "tool-result",
          output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: "background-1" },
        });

        expect(database.tasks()).toHaveLength(1);
        expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
          kind: "BackgroundCommand",
          state: "Running",
        });

        sandbox.files.set(path, "Checking\nChecks passed\n");

        yield* recorder.onRaw(notified);

        expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
          kind: "BackgroundCommand",
          state: "Completed",
          summary: "Checks passed",
        });
        expect(database.tasks()).toHaveLength(1);
        expect(database.outputChunks("task-1")).toEqual([
          { taskId: "task-1", cursor: 1, stream: "Stdout", content: "Checking\nChecks passed\n" },
        ]);
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped.each([true, false])(
    "reconciles an unfinished wait with sandboxAlive=%s",
    (sandboxAlive) => {
      const setup = fixture();
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;

        yield* recorder.onToolCall(WAIT_CALL);
        yield* recorder.reconcile({ sandboxAlive });

        expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
          state: sandboxAlive ? "Cancelled" : "Lost",
          finishedAt: expect.any(Date),
        });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped.each([
    { command: `gh pr checks --watch --repo ${SECRET}` },
    { command: "sleep 10", description: `Watch ${SECRET}` },
  ])("redacts descriptions, output, activity and summaries: $command", (input) => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;
      const call = { ...WAIT_CALL, input };

      yield* recorder.onToolCall(call);
      yield* recorder.onToolResult({
        ...call,
        type: "tool-error",
        output: { stdout: SECRET, stderr: `Could not watch ${SECRET}`, interrupted: false },
        error: new Error(`Failed ${SECRET}`),
      });

      expect(database.task(call.toolCallId)).toMatchObject({
        state: "Failed",
        summary: "Failed [Redacted]",
        activity: "Failed [Redacted]",
      });
      expect(JSON.stringify(database.tasks())).not.toContain(SECRET);
      expect(JSON.stringify(database.outputChunks("task-1"))).not.toContain(SECRET);
      expect(JSON.stringify(database.tasks())).toContain("[Redacted]");
      expect(JSON.stringify(database.outputChunks("task-1"))).toContain("[Redacted]");
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped.each(["timedOut", "timeout", "outputLimitExceeded"])(
    "fails native %s results rather than completing them",
    (status) => {
      const setup = fixture();
      const { database } = setup;

      return Effect.gen(function* () {
        const recorder = yield* setup.recorder;

        yield* recorder.onToolCall(WAIT_CALL);
        yield* recorder.onToolResult({
          ...WAIT_CALL,
          type: "tool-result",
          output: { status, exitCode: 0, output: "Stopped watching" },
        });

        expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
          state: "Failed",
          summary: "Stopped watching",
          finishedAt: expect.any(Date),
        });
      }).pipe(Effect.provide(database.layer));
    },
  );

  it.scoped.each([
    undefined,
    null,
    {},
    "unstructured output",
    { status: "unknown" },
    { output: "Not a terminal result" },
    { stdout: "Missing interruption flag" },
    { status: "completed", exitCode: "0" },
  ])("does not claim success for an unknown or malformed result: %j", (output) => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;

      yield* recorder.onToolCall(WAIT_CALL);
      yield* recorder.onToolResult({ ...WAIT_CALL, type: "tool-result", output });

      expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({
        state: "Running",
        finishedAt: null,
        summary: null,
      });
      expect(database.outputChunks("task-1")).toEqual([]);

      yield* recorder.reconcile({ sandboxAlive: true });

      expect(database.task(WAIT_CALL.toolCallId)).toMatchObject({ state: "Cancelled" });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("leaves host RunCommand rows and lifecycle alone", () => {
    const setup = fixture();
    const { database } = setup;

    database.seedTask({
      id: "host-task",
      conversationId: "conversation-1",
      toolCallId: "host-call",
      kind: "Command",
      commandId: "host-command",
      state: "Running",
    });

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;
      const call = {
        ...WAIT_CALL,
        toolName: "RunCommand",
        toolCallId: "host-call",
        input: { command: "gh pr checks --watch" },
      };

      yield* recorder.onToolCall(call);
      yield* recorder.onToolResult({
        ...call,
        type: "tool-result",
        output: { status: "completed", exitCode: 0 },
      });

      expect(database.calls()).toEqual([]);

      yield* recorder.reconcile({ sandboxAlive: false });

      expect(database.tasks()).toHaveLength(1);
      expect(database.task(call.toolCallId)).toMatchObject({
        state: "Running",
        commandId: "host-command",
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("never fails the turn when persisting a wait fails", () => {
    const setup = fixture();
    const { database } = setup;

    return Effect.gen(function* () {
      const recorder = yield* setup.recorder;

      database.failing.add("task.upsert");

      const result = yield* recorder.onToolCall(WAIT_CALL).pipe(Effect.exit);

      expect(Exit.isSuccess(result)).toBe(true);
      expect(database.tasks()).toEqual([]);
    }).pipe(Effect.provide(database.layer));
  });
});
