import type { HarnessTaskEventOf } from "./harnessTaskEvents";
import type { HarnessActivityContext, HarnessTaskEndState, HarnessTaskState } from "./types";
import { Clock, Effect, HashMap, Option, Ref, String } from "effect";
import { bestEffort, readTaskOutput, updateTask } from "./harnessActivityFlush";
import { findTask, takePendingActivity } from "./harnessActivityState";
import { sealSubagentTranscript } from "./harnessSubagentTranscript";
import { taskEndState } from "./harnessTaskEvents";
import { endHarnessTask, summarizeHarnessTask } from "./harnessTaskRows";

interface EndTaskOptions {
  readonly toolCallId: string;
  readonly state: HarnessTaskEndState;
  readonly finishedAt: Date;
  readonly summary: Option.Option<string>;
}

export const endTask = (context: HarnessActivityContext, options: EndTaskOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;
    const { toolCallId, state, finishedAt, summary } = options;

    const ending = yield* Ref.modify(context.tasks, (tasks) =>
      Option.match(
        Option.filter(HashMap.get(tasks, toolCallId), (task) => Option.isNone(task.end)),
        {
          onNone: () => [Option.none<HarnessTaskState>(), tasks] as const,
          onSome: (task) =>
            [
              Option.some(task),
              HashMap.set(tasks, toolCallId, {
                ...task,
                end: Option.some({ state, finishedAt, persisted: false }),
              }),
            ] as const,
        },
      ),
    );

    if (Option.isNone(ending)) return;

    const { rowId, kind, output } = ending.value;

    yield* readTaskOutput(context, { toolCallId, final: true }).pipe(
      context.outputLock.withPermits(1),
      Effect.when(() => Option.isSome(output)),
    );
    yield* sealSubagentTranscript(context, { toolCallId, finishedAt }).pipe(
      Effect.when(() => kind === "Subagent"),
    );

    const now = yield* Clock.currentTimeMillis;
    const activity = yield* Ref.modify(context.tasks, takePendingActivity({ toolCallId, now }));

    const persisted = yield* endHarnessTask({ rowId, state, finishedAt, summary, activity }).pipe(
      bestEffort("Failed to finish a harness task", { conversationId, taskId: rowId }),
    );

    yield* updateTask(context, {
      toolCallId,
      update: (task) => ({
        ...task,
        end: Option.map(task.end, (end) => ({ ...end, persisted: Option.isSome(persisted) })),
      }),
    });
  });

export const recordTaskNotification = (
  context: HarnessActivityContext,
  event: HarnessTaskEventOf<"TaskNotification">,
) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;

    const task = findTask(yield* Ref.get(context.tasks), {
      toolCallId: event.tool_use_id,
      taskId: event.task_id,
    });

    if (Option.isNone(task)) return;

    const { toolCallId, rowId } = task.value;
    const summary = Option.filter(Option.fromNullable(event.summary), String.isNonEmpty);
    const outputFile = Option.filter(Option.fromNullable(event.output_file), String.isNonEmpty);
    const state = Option.filter(taskEndState(event.status), () => Option.isNone(task.value.end));

    yield* updateTask(context, {
      toolCallId,
      update: (current) => ({
        ...current,
        output: Option.match(outputFile, {
          onNone: () => current.output,
          onSome: (path) => Option.map(current.output, (output) => ({ ...output, path })),
        }),
        codex: Option.map(current.codex, (codex) => ({ ...codex, notifies: false })),
      }),
    });

    if (Option.isSome(state)) {
      const finishedAt = new Date(yield* Clock.currentTimeMillis);

      return yield* endTask(context, { toolCallId, state: state.value, finishedAt, summary });
    }

    yield* Option.match(summary, {
      onNone: () => Effect.void,
      onSome: (text) =>
        summarizeHarnessTask({ rowId, summary: text }).pipe(
          bestEffort("Failed to summarize a harness task", { conversationId, taskId: rowId }),
        ),
    });
  });

export const recordTaskUpdated = (
  context: HarnessActivityContext,
  updated: HarnessTaskEventOf<"TaskUpdated">,
) =>
  Effect.gen(function* () {
    const task = findTask(yield* Ref.get(context.tasks), { taskId: updated.task_id });
    const state = taskEndState(updated.patch.status);

    if (Option.isNone(task) || Option.isNone(state)) return;

    const endedAt = updated.patch.end_time ?? (yield* Clock.currentTimeMillis);

    yield* endTask(context, {
      toolCallId: task.value.toolCallId,
      state: state.value,
      finishedAt: new Date(endedAt),
      summary: Option.none(),
    });
  });
