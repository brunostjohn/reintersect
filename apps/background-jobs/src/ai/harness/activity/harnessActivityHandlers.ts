import type {
  HarnessTaskEvent,
  HarnessTaskEventOf,
  SubagentMessageEvent,
  TaskStartedEvent,
} from "./harnessTaskEvents";
import type { HarnessActivityContext, HarnessActivityServices, HarnessToolCall } from "./types";
import { Array, Effect, HashMap, Match, Option, Predicate, Ref, Schema } from "effect";
import { bestEffort, noteTaskActivity, updateTask } from "./harnessActivityFlush";
import { findTask } from "./harnessActivityState";
import {
  recordCodexChild,
  recordCodexChildSnapshot,
  recordCodexChildStatus,
} from "./harnessCodexChild";
import { newCodexChild } from "./harnessCodexTranscript";
import { noteForegroundCommand } from "./harnessForegroundCommand";
import { noteSentMessage, SEND_MESSAGE_TOOL_NAME } from "./harnessSendMessage";
import { transcribeSubagentMessage } from "./harnessSubagentParts";
import { ToolUseBlock } from "./harnessSubagentTools";
import { recordTaskNotification, recordTaskUpdated } from "./harnessTaskEnd";
import { harnessTaskKind, MONITOR_TOOL_NAME, monitorDescription } from "./harnessTaskEvents";
import { claudeTaskOutputPath, emptyTaskOutput } from "./harnessTaskOutput";
import { updateHarnessTaskKind } from "./harnessTaskRows";
import { adoptAgentTask, resumeTask, trackTask } from "./harnessTaskTracking";
import { recordHarnessWait } from "./harnessTurnWait";

const noteMonitorCall = (
  context: HarnessActivityContext,
  { toolCallId, toolName, input }: HarnessToolCall,
) =>
  Ref.update(context.monitorCalls, HashMap.set(toolCallId, monitorDescription(input))).pipe(
    Effect.when(() => toolName === MONITOR_TOOL_NAME),
  );

export const noteToolCall = (context: HarnessActivityContext, call: HarnessToolCall) =>
  Effect.if(call.toolName === SEND_MESSAGE_TOOL_NAME, {
    onTrue: () => noteSentMessage(context, call),
    onFalse: () =>
      noteMonitorCall(context, call).pipe(Effect.zipRight(noteForegroundCommand(context, call))),
  });

const subagentToolCalls = ({ message }: SubagentMessageEvent) =>
  Predicate.isString(message.content)
    ? []
    : Array.filterMap(message.content, (block) =>
        Option.map(
          Schema.decodeUnknownOption(ToolUseBlock)(block),
          ({ id, name, input }): HarnessToolCall => ({ toolCallId: id, toolName: name, input }),
        ),
      );

interface SubagentStartedOptions {
  readonly event: TaskStartedEvent;
  readonly toolCallId: string;
}

const recordSubagentStarted = (
  context: HarnessActivityContext,
  { event, toolCallId }: SubagentStartedOptions,
) =>
  Effect.gen(function* () {
    const agentId = event.task_id;
    const codex = Option.some(newCodexChild(true)).pipe(
      Option.filter(() => context.options.agentKind === "codex"),
    );

    const known = yield* adoptAgentTask(context, { toolCallId, agentId, codex });

    if (Option.isSome(known)) {
      return yield* resumeTask(context, { toolCallId: known.value, agentId });
    }

    yield* trackTask(context, {
      toolCallId,
      taskId: Option.some(agentId),
      kind: "Subagent",
      description: event.description,
      output: Option.none(),
      codex,
      prompt: Option.fromNullable(event.prompt),
    });
  });

const recordStarted = (context: HarnessActivityContext, event: TaskStartedEvent) =>
  Effect.gen(function* () {
    const monitorCalls = yield* Ref.get(context.monitorCalls);
    const started = Option.all({
      kind: harnessTaskKind(event, monitorCalls),
      toolCallId: Option.fromNullable(event.tool_use_id),
    });

    if (Option.isNone(started)) return;

    const { kind, toolCallId } = started.value;

    if (kind === "Subagent") return yield* recordSubagentStarted(context, { event, toolCallId });

    const known = HashMap.get(yield* Ref.get(context.tasks), toolCallId);
    const output = Option.some(
      emptyTaskOutput(claudeTaskOutputPath({ sessionId: event.session_id, taskId: event.task_id })),
    ).pipe(Option.filter(() => event.task_type === "local_bash"));

    if (Option.isSome(known)) {
      if (Option.isSome(known.value.end)) return;

      yield* updateHarnessTaskKind({ rowId: known.value.rowId, kind }).pipe(
        bestEffort("Failed to update a harness task's kind", {
          conversationId: context.options.conversationId,
          taskId: known.value.rowId,
        }),
        Effect.when(() => known.value.kind !== kind),
      );

      return yield* updateTask(context, {
        toolCallId,
        update: (task) => ({
          ...task,
          kind,
          taskId: Option.some(event.task_id),
          output: Option.orElse(task.output, () => output),
        }),
      });
    }

    yield* trackTask(context, {
      toolCallId,
      taskId: Option.some(event.task_id),
      kind,
      description: Option.getOrElse(
        Option.flatten(HashMap.get(monitorCalls, toolCallId)),
        () => event.description,
      ),
      output,
      codex: Option.none(),
      prompt: Option.none(),
    });
  });

const subagentTaskFor = (context: HarnessActivityContext, message: SubagentMessageEvent) =>
  Effect.gen(function* () {
    const known = findTask(yield* Ref.get(context.tasks), {
      toolCallId: message.parent_tool_use_id,
    });

    if (Option.isSome(known)) return Option.some(known.value.toolCallId);

    const description = Option.firstSomeOf([
      Option.fromNullable(message.task_description),
      Option.fromNullable(message.subagent_type),
    ]);

    if (Option.isNone(description)) return Option.none<string>();

    return yield* trackTask(context, {
      toolCallId: message.parent_tool_use_id,
      taskId: Option.none(),
      kind: "Subagent",
      description: description.value,
      output: Option.none(),
      codex: Option.none(),
      prompt: Option.none(),
    });
  });

const recordSubagentMessage = (context: HarnessActivityContext, message: SubagentMessageEvent) =>
  Effect.gen(function* () {
    yield* Effect.forEach(subagentToolCalls(message), (call) => noteMonitorCall(context, call), {
      discard: true,
    });

    const toolCallId = yield* subagentTaskFor(context, message);

    if (Option.isNone(toolCallId)) return;

    yield* updateTask(context, {
      toolCallId: toolCallId.value,
      update: (task) =>
        task.kind === "Subagent"
          ? { ...task, transcript: transcribeSubagentMessage(task.transcript, message) }
          : task,
    });
  });

const recordProgress = (
  context: HarnessActivityContext,
  progress: HarnessTaskEventOf<"TaskProgress">,
) =>
  Effect.gen(function* () {
    const task = findTask(yield* Ref.get(context.tasks), {
      toolCallId: progress.tool_use_id,
      taskId: progress.task_id,
    });

    if (Option.isNone(task) || task.value.kind !== "Subagent") return;

    yield* noteTaskActivity(context, {
      toolCallId: task.value.toolCallId,
      text: progress.summary ?? progress.description,
    });
  });

export const handleHarnessTaskEvent = (context: HarnessActivityContext, event: HarnessTaskEvent) =>
  Match.value(event).pipe(
    Match.withReturnType<Effect.Effect<void, never, HarnessActivityServices>>(),
    Match.tagsExhaustive({
      TaskStarted: (started) => recordStarted(context, started),
      TaskProgress: (progress) => recordProgress(context, progress),
      TaskUpdated: (updated) => recordTaskUpdated(context, updated),
      TaskNotification: (notification) => recordTaskNotification(context, notification),
      SubagentMessage: (message) => recordSubagentMessage(context, message),
      HarnessWait: (wait) => recordHarnessWait(context, wait),
      CodexChild: (child) => recordCodexChild(context, child),
      CodexChildStatus: (status) => recordCodexChildStatus(context, status),
      CodexChildSnapshot: (snapshot) => recordCodexChildSnapshot(context, snapshot),
    }),
  );
