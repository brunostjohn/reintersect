import type { HarnessMonitorCalls, HarnessTaskEndState, HarnessTaskKind } from "./types";
import { HashMap, Option, pipe, Record, Schema, String } from "effect";

export const MONITOR_TOOL_NAME = "Monitor";

const OptionalString = Schema.optionalWith(Schema.String, { nullable: true });

const OptionalBoolean = Schema.optionalWith(Schema.Boolean, { nullable: true });

const SystemEvent = <Subtype extends string>(subtype: Subtype) => ({
  type: Schema.Literal("system"),
  subtype: Schema.Literal(subtype),
  task_id: Schema.String,
});

export const TaskStartedEvent = Schema.Struct({
  ...SystemEvent("task_started"),
  tool_use_id: OptionalString,
  description: Schema.String,
  task_type: OptionalString,
  subagent_type: OptionalString,
  is_backgrounded: OptionalBoolean,
  skip_transcript: OptionalBoolean,
  ambient: OptionalBoolean,
  prompt: OptionalString,
  session_id: Schema.String,
}).pipe(Schema.attachPropertySignature("_tag", "TaskStarted"));

export type TaskStartedEvent = typeof TaskStartedEvent.Type;

const TaskProgressEvent = Schema.Struct({
  ...SystemEvent("task_progress"),
  tool_use_id: OptionalString,
  description: Schema.String,
  summary: OptionalString,
}).pipe(Schema.attachPropertySignature("_tag", "TaskProgress"));

const TaskUpdatedEvent = Schema.Struct({
  ...SystemEvent("task_updated"),
  patch: Schema.Struct({
    status: OptionalString,
    end_time: Schema.optionalWith(Schema.Number, { nullable: true }),
  }),
}).pipe(Schema.attachPropertySignature("_tag", "TaskUpdated"));

const TaskNotificationEvent = Schema.Struct({
  ...SystemEvent("task_notification"),
  tool_use_id: OptionalString,
  status: Schema.String,
  output_file: OptionalString,
  summary: OptionalString,
}).pipe(Schema.attachPropertySignature("_tag", "TaskNotification"));

export const SubagentMessageEvent = Schema.Struct({
  type: Schema.Literal("assistant", "user"),
  parent_tool_use_id: Schema.String,
  message: Schema.Struct({
    id: OptionalString,
    content: Schema.Union(Schema.String, Schema.Array(Schema.Unknown)),
  }),
  tool_use_result: Schema.optional(Schema.Unknown),
  task_description: OptionalString,
  subagent_type: OptionalString,
}).pipe(Schema.attachPropertySignature("_tag", "SubagentMessage"));

export type SubagentMessageEvent = typeof SubagentMessageEvent.Type;

const HarnessWaitEvent = Schema.Struct({
  type: Schema.Literal("reintersect_harness_wait"),
  state: Schema.Literal("waiting", "resumed", "done"),
  tasks: Schema.Array(
    Schema.Struct({
      taskId: Schema.String,
      toolUseId: Schema.optional(Schema.String),
      kind: Schema.Literal("monitor", "agent", "workflow"),
      description: Schema.String,
    }),
  ),
  reason: Schema.optional(Schema.Literal("settled", "limit", "stopped", "ended")),
}).pipe(Schema.attachPropertySignature("_tag", "HarnessWait"));

const CodexChild = {
  parentToolCallId: Schema.String,
  childThreadId: Schema.String,
};

const CodexChildEvent = Schema.Struct({
  type: Schema.Literal("reintersect_codex_child"),
  ...CodexChild,
  method: Schema.String,
  params: Schema.Unknown,
}).pipe(Schema.attachPropertySignature("_tag", "CodexChild"));

const CodexChildStatusEvent = Schema.Struct({
  type: Schema.Literal("reintersect_codex_child_status"),
  ...CodexChild,
  status: Schema.String,
}).pipe(Schema.attachPropertySignature("_tag", "CodexChildStatus"));

const CodexChildSnapshotEvent = Schema.Struct({
  type: Schema.Literal("reintersect_codex_child_snapshot"),
  ...CodexChild,
  turns: Schema.Array(Schema.Unknown),
  truncated: OptionalBoolean,
}).pipe(Schema.attachPropertySignature("_tag", "CodexChildSnapshot"));

export const HarnessTaskEvent = Schema.Union(
  TaskStartedEvent,
  TaskProgressEvent,
  TaskUpdatedEvent,
  TaskNotificationEvent,
  SubagentMessageEvent,
  HarnessWaitEvent,
  CodexChildEvent,
  CodexChildStatusEvent,
  CodexChildSnapshotEvent,
);

export type HarnessTaskEvent = typeof HarnessTaskEvent.Type;

export type HarnessTaskEventOf<Tag extends HarnessTaskEvent["_tag"]> = Extract<
  HarnessTaskEvent,
  { readonly _tag: Tag }
>;

const END_STATES: Record.ReadonlyRecord<string, HarnessTaskEndState> = {
  completed: "Completed",
  failed: "Failed",
  killed: "Cancelled",
  stopped: "Cancelled",
};

export const taskEndState = (status: string | undefined) =>
  pipe(
    Option.fromNullable(status),
    Option.flatMap((value) => Record.get(END_STATES, value)),
  );

const MonitorInput = Schema.Struct({ description: Schema.optional(Schema.String) });

const MonitorToolInput = Schema.Union(MonitorInput, Schema.parseJson(MonitorInput));

export const monitorDescription = (input: unknown) =>
  pipe(
    Schema.decodeUnknownOption(MonitorToolInput)(input),
    Option.flatMap(({ description }) => Option.fromNullable(description)),
    Option.filter((description) => String.isNonEmpty(String.trim(description))),
  );

const startedByMonitor = (event: TaskStartedEvent, monitorCalls: HarnessMonitorCalls) =>
  event.task_type === "monitor_mcp" ||
  (event.task_type === "local_bash" &&
    Option.exists(Option.fromNullable(event.tool_use_id), (toolUseId) =>
      HashMap.has(monitorCalls, toolUseId),
    ));

export const harnessTaskKind = (event: TaskStartedEvent, monitorCalls: HarnessMonitorCalls) => {
  if (event.skip_transcript === true || event.ambient === true) {
    return Option.none<HarnessTaskKind>();
  }
  if (startedByMonitor(event, monitorCalls)) return Option.some<HarnessTaskKind>("Monitor");
  if (event.task_type === "local_agent") return Option.some<HarnessTaskKind>("Subagent");
  if (event.task_type === undefined && event.subagent_type !== undefined) {
    return Option.some<HarnessTaskKind>("Subagent");
  }
  if (event.task_type === "local_bash" && event.is_backgrounded === true) {
    return Option.some<HarnessTaskKind>("BackgroundCommand");
  }

  return Option.none<HarnessTaskKind>();
};
