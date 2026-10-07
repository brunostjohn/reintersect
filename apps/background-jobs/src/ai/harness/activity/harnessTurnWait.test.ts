import { describe, expect, it } from "@effect/vitest";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Logger, Ref, TestClock } from "effect";
import {
  ACTIVITY_TEST_TURN,
  makeActivityTestDatabase,
  makeSandboxFiles,
} from "./activityTestFixtures";
import { makeHarnessActivityRecorder } from "./harnessActivityRecorder";

const CONVERSATION_ID = "conversation-1";
const SESSION_ID = "session-1";

const MONITOR = { taskId: "b-watch", toolUseId: "toolu_watch", kind: "monitor", description: "PR" };
const AGENT = { taskId: "a-agent", toolUseId: "toolu_agent", kind: "agent", description: "Survey" };

const makeRecorder = Effect.gen(function* () {
  return yield* makeHarnessActivityRecorder({
    ...ACTIVITY_TEST_TURN,
    conversationId: CONVERSATION_ID,
    assistantMessageId: yield* Ref.make("assistant-1"),
    readSandboxFile: makeSandboxFiles().readSandboxFile,
    secrets: [],
  });
});

const wait = (state: string, tasks: ReadonlyArray<typeof MONITOR>, reason?: string) => ({
  type: "reintersect_harness_wait",
  state,
  tasks,
  ...(reason === undefined ? {} : { reason }),
});

const waitEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured.filter(({ event }) => event.startsWith("agent_turn_wait_"));
});

describe("harness turn waits", () => {
  it.scoped("captures one event when the wait starts and one when it ends", () => {
    const database = makeActivityTestDatabase();

    return Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* recorder.onRaw(wait("waiting", [MONITOR]));
      yield* TestClock.adjust("30 seconds");
      yield* recorder.onRaw(wait("waiting", [MONITOR, AGENT]));
      yield* recorder.onRaw(wait("resumed", []));
      yield* recorder.onRaw(wait("waiting", [AGENT]));
      yield* TestClock.adjust("10 seconds");
      yield* recorder.onRaw(wait("done", [], "settled"));
      yield* recorder.onRaw(wait("waiting", [MONITOR]));
      yield* recorder.reconcile({ sandboxAlive: true });

      const events = yield* waitEvents;

      expect(events.map(({ event }) => event)).toStrictEqual([
        "agent_turn_wait_started",
        "agent_turn_wait_ended",
      ]);
      expect(events[0]).toMatchObject({
        distinctId: "user-1",
        properties: {
          conversation_id: CONVERSATION_ID,
          stream_id: "stream-1",
          agent_kind: "claudeCode",
          hold_kinds: ["monitor"],
        },
      });
      expect(events[1]).toMatchObject({
        distinctId: "user-1",
        properties: {
          conversation_id: CONVERSATION_ID,
          stream_id: "stream-1",
          agent_kind: "claudeCode",
          hold_kinds: ["agent", "monitor"],
          reason: "settled",
          duration_ms: 40_000,
          woke: true,
        },
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("ends a wait the bridge never closed as interrupted at turn end", () => {
    const database = makeActivityTestDatabase();

    return Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* recorder.onRaw(wait("waiting", [MONITOR]));
      yield* TestClock.adjust("5 seconds");
      yield* recorder.reconcile({ sandboxAlive: false });
      yield* recorder.onRaw(wait("done", [], "ended"));

      const events = yield* waitEvents;

      expect(events.map(({ event }) => event)).toStrictEqual([
        "agent_turn_wait_started",
        "agent_turn_wait_ended",
      ]);
      expect(events[1]?.properties).toMatchObject({
        hold_kinds: ["monitor"],
        reason: "interrupted",
        duration_ms: 5000,
        woke: false,
      });
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("logs a wait that ends at its limit", () => {
    const database = makeActivityTestDatabase();
    const logs: Array<{ readonly level: string; readonly message: unknown }> = [];
    const collect = Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    });

    return Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* recorder.onRaw(wait("waiting", [MONITOR]));
      yield* TestClock.adjust("90 seconds");
      yield* recorder.onRaw(wait("done", [MONITOR], "limit"));

      const events = yield* waitEvents;

      expect(events[1]?.properties).toMatchObject({
        reason: "limit",
        duration_ms: 90_000,
        woke: false,
      });
      expect(logs).toContainEqual({
        level: "INFO",
        message: expect.arrayContaining([expect.stringContaining("wait limit")]),
      });
    }).pipe(
      Effect.provide(Layer.mergeAll(database.layer, Logger.replace(Logger.defaultLogger, collect))),
    );
  });

  it.scoped("ignores a turn that never waited", () => {
    const database = makeActivityTestDatabase();

    return Effect.gen(function* () {
      const recorder = yield* makeRecorder;

      yield* recorder.onRaw(wait("resumed", []));
      yield* recorder.onRaw(wait("done", [], "settled"));
      yield* recorder.onRaw(wait("waiting", [{ ...MONITOR, kind: "teammate" }]));
      yield* recorder.reconcile({ sandboxAlive: true });

      expect(yield* waitEvents).toStrictEqual([]);
    }).pipe(Effect.provide(database.layer));
  });

  it.scoped("keeps recording the turn's tasks when analytics is down", () => {
    const database = makeActivityTestDatabase();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* makeRecorder;

      yield* posthog.failCaptures;

      const waited = yield* recorder.onRaw(wait("waiting", [MONITOR])).pipe(Effect.exit);

      yield* recorder.onToolCall({ toolCallId: "toolu_watch", toolName: "Monitor", input: {} });
      yield* recorder.onRaw({
        type: "system",
        subtype: "task_started",
        session_id: SESSION_ID,
        task_id: "b-watch",
        tool_use_id: "toolu_watch",
        description: "PR checks",
        task_type: "local_bash",
      });

      const ended = yield* recorder.reconcile({ sandboxAlive: true }).pipe(Effect.exit);

      expect(Exit.isSuccess(waited)).toBe(true);
      expect(Exit.isSuccess(ended)).toBe(true);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(2);
      expect(database.task("toolu_watch")).toMatchObject({ kind: "Monitor", state: "Cancelled" });
    }).pipe(Effect.provide(database.layer));
  });
});
