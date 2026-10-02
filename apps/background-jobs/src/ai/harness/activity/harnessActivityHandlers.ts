import type { PrismaService } from "@reintersect/database";
import type {
  HarnessTaskEvent,
  HarnessTaskEventOf,
  SubagentMessageEvent,
  TaskStartedEvent,
} from "./harnessTaskEvents";
import type { HarnessActivityContext, HarnessTaskKind, HarnessTaskOutput } from "./types";
import { Effect, HashMap, Match, Option, Ref } from "effect";
import { bestEffort, noteTaskActivity, updateTask } from "./harnessActivityFlush";
import { findTask, newTaskState } from "./harnessActivityState";
import { transcribeSubagentMessage } from "./harnessSubagentParts";
import { recordTaskNotification, recordTaskUpdated } from "./harnessTaskEnd";
import { harnessTaskKind } from "./harnessTaskEvents";
import { claudeTaskOutputPath, emptyTaskOutput } from "./harnessTaskOutput";
import { upsertHarnessTask } from "./harnessTaskRows";

interface TrackTaskOptions {
  readonly toolCallId: string;
  readonly taskId: Option.Option<string>;
  readonly kind: HarnessTaskKind;
  readonly description: string;
  readonly output: Option.Option<HarnessTaskOutput>;
}

const trackTask = (context: HarnessActivityContext, options: TrackTaskOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;
    const { toolCallId, taskId, kind, description, output } = options;
    const assistantMessageId = yield* Ref.get(context.options.assistantMessageId);

    const rowId = yield* upsertHarnessTask({
      conversationId,
      assistantMessageId,
      toolCallId,
      kind,
      description,
    }).pipe(bestEffort("Failed to record a harness task", { conversationId, kind }));

    yield* Option.match(rowId, {
      onNone: () => Effect.void,
      onSome: (id) =>
        Ref.update(context.tasks, (tasks) =>
          HashMap.set(
            tasks,
            toolCallId,
            newTaskState({ toolCallId, taskId, rowId: id, kind, output }),
          ),
        ),
    });
  });

const recordStarted = (context: HarnessActivityContext, event: TaskStartedEvent) =>
  Effect.gen(function* () {
    const started = Option.all({
      kind: harnessTaskKind(event),
      toolCallId: Option.fromNullable(event.tool_use_id),
    });

    if (Option.isNone(started)) return;

    const { kind, toolCallId } = started.value;
    const known = HashMap.has(yield* Ref.get(context.tasks), toolCallId);

    if (known) {
      return yield* updateTask(context, {
        toolCallId,
        update: (task) => ({ ...task, taskId: Option.some(event.task_id) }),
      });
    }

    yield* trackTask(context, {
      toolCallId,
      taskId: Option.some(event.task_id),
      kind,
      description: event.description,
      output: Option.some(
        emptyTaskOutput(
          claudeTaskOutputPath({ sessionId: event.session_id, taskId: event.task_id }),
        ),
      ).pipe(Option.filter(() => kind === "BackgroundCommand")),
    });
  });

const recordSubagentMessage = (context: HarnessActivityContext, message: SubagentMessageEvent) =>
  Effect.gen(function* () {
    const toolCallId = message.parent_tool_use_id;

    const known = HashMap.has(yield* Ref.get(context.tasks), toolCallId);
    const description = Option.firstSomeOf([
      Option.fromNullable(message.task_description),
      Option.fromNullable(message.subagent_type),
    ]);

    if (!known) {
      if (Option.isNone(description)) return;

      yield* trackTask(context, {
        toolCallId,
        taskId: Option.none(),
        kind: "Subagent",
        description: description.value,
        output: Option.none(),
      });
    }

    yield* updateTask(context, {
      toolCallId,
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
    Match.withReturnType<Effect.Effect<void, never, PrismaService>>(),
    Match.tagsExhaustive({
      TaskStarted: (started) => recordStarted(context, started),
      TaskProgress: (progress) => recordProgress(context, progress),
      TaskUpdated: (updated) => recordTaskUpdated(context, updated),
      TaskNotification: (notification) => recordTaskNotification(context, notification),
      SubagentMessage: (message) => recordSubagentMessage(context, message),
    }),
  );
