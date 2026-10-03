import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";
import { loadRawValues } from "./activityTestFixtures";
import {
  HarnessTaskEvent,
  harnessTaskKind,
  TaskStartedEvent,
  taskEndState,
} from "./harnessTaskEvents";

const decode = (rawValue: unknown) => Schema.decodeUnknownOption(HarnessTaskEvent)(rawValue);

const started = (fields: Record<string, unknown>) =>
  Schema.decodeUnknownSync(TaskStartedEvent)({
    type: "system",
    subtype: "task_started",
    task_id: "task-1",
    tool_use_id: "toolu_1",
    description: "Do the thing",
    session_id: "session-1",
    ...fields,
  });

describe("HarnessTaskEvent", () => {
  it.effect("decodes the task events and subagent messages of a captured Claude turn", () =>
    Effect.gen(function* () {
      const rawValues = yield* loadRawValues("claudeActivity");

      const tags = Array.filterMap(rawValues, (rawValue) =>
        Option.map(decode(rawValue), (event) => event._tag),
      );

      expect(tags).toStrictEqual([
        "TaskStarted",
        "TaskStarted",
        "SubagentMessage",
        "TaskProgress",
        "SubagentMessage",
        "SubagentMessage",
        "TaskUpdated",
        "TaskNotification",
      ]);
    }),
  );

  it.effect("ignores every raw value of a Codex turn", () =>
    Effect.gen(function* () {
      const rawValues = yield* loadRawValues("codexTurn");

      expect(Array.filterMap(rawValues, decode)).toStrictEqual([]);
    }),
  );

  it("tracks a Codex background agent as a subagent task", () => {
    const events = Array.filterMap(
      [
        {
          type: "system",
          subtype: "task_started",
          task_id: "thread-child",
          tool_use_id: "spawn-1",
          description: "Research the auth flow",
          task_type: "local_agent",
          is_backgrounded: true,
          session_id: "thread-parent",
        },
        {
          type: "system",
          subtype: "task_notification",
          task_id: "thread-child",
          tool_use_id: "spawn-1",
          status: "completed",
          summary: "Found the bug.",
          session_id: "thread-parent",
        },
      ],
      decode,
    );

    expect(events.map(({ _tag }) => _tag)).toStrictEqual(["TaskStarted", "TaskNotification"]);
    expect(
      events[0]?._tag === "TaskStarted" ? harnessTaskKind(events[0]) : Option.none(),
    ).toStrictEqual(Option.some("Subagent"));
  });

  it("ignores stream events, level signals and unknown shapes", () => {
    const ignored = [
      null,
      42,
      "task_started",
      { type: "stream_event", event: { type: "message_stop" }, parent_tool_use_id: null },
      { type: "system", subtype: "background_tasks_changed", tasks: [] },
      { type: "system", subtype: "init", model: "claude-sonnet-5-5" },
      { type: "system", subtype: "task_started", task_id: "task-1" },
      { type: "assistant", message: { content: [] }, parent_tool_use_id: null },
      { type: "tool_progress", tool_use_id: "toolu_1", parent_tool_use_id: "toolu_2" },
    ];

    expect(ignored.map(decode).every(Option.isNone)).toBe(true);
  });

  it("keeps unknown fields out of the way and accepts null optionals", () => {
    const event = decode({
      type: "system",
      subtype: "task_notification",
      task_id: "task-1",
      tool_use_id: null,
      status: "completed",
      output_file: "",
      summary: null,
      usage: { total_tokens: 1 },
      resource_links: [],
    });

    expect(Option.map(event, ({ _tag }) => _tag)).toStrictEqual(Option.some("TaskNotification"));
  });
});

describe("harnessTaskKind", () => {
  it("tracks agents and background shells only", () => {
    expect(harnessTaskKind(started({ task_type: "local_agent" }))).toStrictEqual(
      Option.some("Subagent"),
    );
    expect(harnessTaskKind(started({ subagent_type: "general-purpose" }))).toStrictEqual(
      Option.some("Subagent"),
    );
    expect(
      harnessTaskKind(started({ task_type: "local_bash", is_backgrounded: true })),
    ).toStrictEqual(Option.some("BackgroundCommand"));
    expect(
      harnessTaskKind(started({ task_type: "local_bash", is_backgrounded: false })),
    ).toStrictEqual(Option.none());
    expect(harnessTaskKind(started({ task_type: "mcp_task" }))).toStrictEqual(Option.none());
    expect(harnessTaskKind(started({ task_type: "local_agent", ambient: true }))).toStrictEqual(
      Option.none(),
    );
  });
});

describe("taskEndState", () => {
  it("maps terminal statuses and leaves live ones alone", () => {
    expect(taskEndState("completed")).toStrictEqual(Option.some("Completed"));
    expect(taskEndState("failed")).toStrictEqual(Option.some("Failed"));
    expect(taskEndState("killed")).toStrictEqual(Option.some("Cancelled"));
    expect(taskEndState("stopped")).toStrictEqual(Option.some("Cancelled"));
    expect(taskEndState("running")).toStrictEqual(Option.none());
    expect(taskEndState("paused")).toStrictEqual(Option.none());
    expect(taskEndState(undefined)).toStrictEqual(Option.none());
  });
});
