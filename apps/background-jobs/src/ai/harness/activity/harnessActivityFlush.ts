import type {
  HarnessActivityContext,
  HarnessActivityWrite,
  HarnessActivityWriteError,
  HarnessTaskPartsBatch,
  HarnessTaskState,
} from "./types";
import { Array, Clock, Effect, HashMap, Option, pipe, Ref } from "effect";
import {
  commitPartBatch,
  noteActivity,
  pendingPartBatch,
  pendingPartBatches,
  takeDueActivities,
} from "./harnessActivityState";
import { activityLine, hasUnreadOutput, nextTaskOutput } from "./harnessTaskOutput";
import {
  appendHarnessTaskOutput,
  appendHarnessTaskParts,
  writeHarnessTaskActivity,
} from "./harnessTaskRows";

type Annotations = Readonly<Record<string, string>>;

export const bestEffort =
  (label: string, annotations: Annotations) =>
  <A, R>(effect: Effect.Effect<A, HarnessActivityWriteError, R>) => {
    const skip = (error: HarnessActivityWriteError) =>
      Effect.logWarning(label, { cause: error, ...annotations }).pipe(Effect.as(Option.none<A>()));

    return effect.pipe(
      Effect.map(Option.some),
      Effect.catchTags({
        PrismaConnectionError: skip,
        PrismaDbConstraintError: skip,
        PrismaForeignKeyConstraintError: skip,
        PrismaInputValidationError: skip,
        PrismaMissingRequiredValueError: skip,
        PrismaRelatedRecordNotFoundError: skip,
        PrismaTransactionConflictError: skip,
        PrismaUniqueConstraintError: skip,
        PrismaValueOutOfRangeError: skip,
        PrismaValueTooLongError: skip,
      }),
    );
  };

interface UpdateTaskOptions {
  readonly toolCallId: string;
  readonly update: (task: HarnessTaskState) => HarnessTaskState;
}

export const updateTask = (
  context: HarnessActivityContext,
  { toolCallId, update }: UpdateTaskOptions,
) => Ref.update(context.tasks, (tasks) => HashMap.modify(tasks, toolCallId, update));

interface NoteTaskActivityOptions {
  readonly toolCallId: string;
  readonly text: string;
}

export const noteTaskActivity = (
  context: HarnessActivityContext,
  { toolCallId, text }: NoteTaskActivityOptions,
) =>
  Effect.gen(function* () {
    const line = activityLine(text);

    if (line.length === 0) return;

    const now = yield* Clock.currentTimeMillis;

    const due = yield* Ref.modify(context.tasks, (tasks) =>
      Option.match(HashMap.get(tasks, toolCallId), {
        onNone: () => [Option.none<HarnessActivityWrite>(), tasks] as const,
        onSome: (task) => {
          const [write, noted] = noteActivity({ line, now })(task);

          return [
            Option.map(
              write,
              (activity): HarnessActivityWrite => ({ rowId: task.rowId, activity }),
            ),
            HashMap.set(tasks, toolCallId, noted),
          ] as const;
        },
      }),
    );

    yield* Option.match(due, {
      onNone: () => Effect.void,
      onSome: (write) =>
        writeHarnessTaskActivity(write).pipe(
          bestEffort("Failed to record harness task activity", {
            conversationId: context.options.conversationId,
            taskId: write.rowId,
          }),
        ),
    });
  });

const appendPartBatch = (context: HarnessActivityContext, batch: HarnessTaskPartsBatch) =>
  appendHarnessTaskParts(batch).pipe(
    Effect.zipRight(Ref.update(context.tasks, commitPartBatch(batch))),
    bestEffort("Failed to record harness subagent parts", {
      conversationId: context.options.conversationId,
      taskId: batch.rowId,
    }),
  );

export const flushTaskParts = (context: HarnessActivityContext, toolCallId: string) =>
  Effect.gen(function* () {
    const tasks = yield* Ref.get(context.tasks);
    const batch = Option.flatMap(HashMap.get(tasks, toolCallId), pendingPartBatch);

    yield* Option.match(batch, {
      onNone: () => Effect.void,
      onSome: (pending) => appendPartBatch(context, pending),
    });
  }).pipe(context.flushLock.withPermits(1));

interface FlushTasksOptions {
  readonly force: boolean;
}

export const flushTasks = (context: HarnessActivityContext, { force }: FlushTasksOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;

    const now = yield* Clock.currentTimeMillis;
    const batches = pendingPartBatches(yield* Ref.get(context.tasks));
    const activities = yield* Ref.modify(context.tasks, takeDueActivities({ now, force }));

    yield* Effect.forEach(batches, (batch) => appendPartBatch(context, batch), { discard: true });
    yield* Effect.forEach(
      activities,
      (write) =>
        writeHarnessTaskActivity(write).pipe(
          bestEffort("Failed to record harness task activity", {
            conversationId,
            taskId: write.rowId,
          }),
        ),
      { discard: true },
    );
  }).pipe(context.flushLock.withPermits(1));

interface ReadTaskOutputOptions {
  readonly toolCallId: string;
  readonly final: boolean;
}

export const readTaskOutput = (
  context: HarnessActivityContext,
  { toolCallId, final }: ReadTaskOutputOptions,
) =>
  Effect.gen(function* () {
    const { conversationId, secrets } = context.options;

    const tasks = yield* Ref.get(context.tasks);
    const found = pipe(
      HashMap.get(tasks, toolCallId),
      Option.flatMap((task) =>
        Option.map(
          Option.filter(task.output, ({ truncated }) => !truncated),
          (readable) => ({ rowId: task.rowId, output: readable }),
        ),
      ),
    );

    if (Option.isNone(found)) return;

    const { rowId, output } = found.value;
    const annotations = { conversationId, taskId: rowId };
    const slice = yield* context.readOutputSlice(output.path, output.offset);

    if (Option.isNone(slice)) return;
    if (slice.value.size === 0 && (!final || output.carry.length === 0)) return;

    const next = nextTaskOutput({ output, slice: slice.value, secrets, final });
    const stored = Array.isNonEmptyReadonlyArray(next.chunks)
      ? yield* appendHarnessTaskOutput({ rowId, chunks: next.chunks }).pipe(
          bestEffort("Failed to record harness task output", annotations),
        )
      : Option.some(undefined);

    if (Option.isNone(stored)) return;

    yield* updateTask(context, {
      toolCallId,
      update: (task) => ({ ...task, output: Option.some(next.output) }),
    });
    yield* Option.match(next.lastLine, {
      onNone: () => Effect.void,
      onSome: (text) => noteTaskActivity(context, { toolCallId, text }),
    });
  });

export const pollTaskOutputs = (context: HarnessActivityContext) =>
  Effect.gen(function* () {
    const tasks = yield* Ref.get(context.tasks);
    const running = HashMap.filter(
      tasks,
      (task) => Option.isNone(task.end) && hasUnreadOutput(task.output),
    );

    yield* Effect.forEach(
      HashMap.keys(running),
      (toolCallId) => readTaskOutput(context, { toolCallId, final: false }),
      { discard: true },
    );
  }).pipe(context.outputLock.withPermits(1));
