import type {
  HarnessActivityWrite,
  HarnessTaskActivity,
  HarnessTaskKind,
  HarnessTaskOutput,
  HarnessTaskPartsBatch,
  HarnessTaskState,
  HarnessTasks,
} from "./types";
import { Array, Duration, HashMap, Option, pipe } from "effect";
import { emptySubagentTranscript } from "./harnessSubagentParts";

type Taken<A> = readonly [ReadonlyArray<A>, HarnessTasks];

const ACTIVITY_INTERVAL = Duration.seconds(1);

const activityDue = (activity: HarnessTaskActivity, now: number) =>
  Option.match(activity.writtenAt, {
    onNone: () => true,
    onSome: (writtenAt) => now - writtenAt >= Duration.toMillis(ACTIVITY_INTERVAL),
  });

const written = (line: string, now: number): HarnessTaskActivity => ({
  writtenAt: Option.some(now),
  pending: Option.none(),
  last: Option.some(line),
});

interface TaskLookup {
  readonly toolCallId?: string | undefined;
  readonly taskId: string;
}

export const findTask = (tasks: HarnessTasks, { toolCallId, taskId }: TaskLookup) =>
  pipe(
    Option.fromNullable(toolCallId),
    Option.flatMap((key) => HashMap.get(tasks, key)),
    Option.orElse(() =>
      Option.map(
        HashMap.findFirst(tasks, (task) => Option.contains(task.taskId, taskId)),
        ([, task]) => task,
      ),
    ),
  );

interface NewTaskStateOptions {
  readonly toolCallId: string;
  readonly taskId: Option.Option<string>;
  readonly rowId: string;
  readonly kind: HarnessTaskKind;
  readonly output: Option.Option<HarnessTaskOutput>;
}

export const newTaskState = (options: NewTaskStateOptions): HarnessTaskState => ({
  ...options,
  end: Option.none(),
  activity: { writtenAt: Option.none(), pending: Option.none(), last: Option.none() },
  transcript: emptySubagentTranscript(),
});

interface NoteActivityOptions {
  readonly line: string;
  readonly now: number;
}

export const noteActivity =
  ({ line, now }: NoteActivityOptions) =>
  (task: HarnessTaskState): readonly [Option.Option<string>, HarnessTaskState] => {
    const { activity } = task;

    if (Option.contains(activity.last, line)) {
      return [Option.none(), { ...task, activity: { ...activity, pending: Option.none() } }];
    }
    if (activityDue(activity, now)) {
      return [Option.some(line), { ...task, activity: written(line, now) }];
    }

    return [Option.none(), { ...task, activity: { ...activity, pending: Option.some(line) } }];
  };

interface TakeActivitiesOptions {
  readonly now: number;
  readonly force: boolean;
}

export const takeDueActivities =
  ({ now, force }: TakeActivitiesOptions) =>
  (tasks: HarnessTasks) => {
    const nothing: Taken<HarnessActivityWrite> = [[], tasks];

    return HashMap.reduce(tasks, nothing, ([writes, next], task): Taken<HarnessActivityWrite> => {
      const due = Option.filter(
        task.activity.pending,
        () => force || activityDue(task.activity, now),
      );

      if (Option.isNone(due)) return [writes, next];

      return [
        [...writes, { rowId: task.rowId, activity: due.value }],
        HashMap.set(next, task.toolCallId, { ...task, activity: written(due.value, now) }),
      ];
    });
  };

interface TakePendingActivityOptions {
  readonly toolCallId: string;
  readonly now: number;
}

export const takePendingActivity =
  ({ toolCallId, now }: TakePendingActivityOptions) =>
  (tasks: HarnessTasks): readonly [Option.Option<string>, HarnessTasks] => {
    const pending = Option.flatMap(HashMap.get(tasks, toolCallId), (task) => task.activity.pending);

    if (Option.isNone(pending)) return [pending, tasks];

    return [
      pending,
      HashMap.modify(tasks, toolCallId, (task) => ({
        ...task,
        activity: written(pending.value, now),
      })),
    ];
  };

export const pendingPartBatch = ({
  toolCallId,
  rowId,
  transcript,
}: HarnessTaskState): Option.Option<HarnessTaskPartsBatch> =>
  Array.isNonEmptyReadonlyArray(transcript.pending)
    ? Option.some({ toolCallId, rowId, cursor: transcript.nextCursor, parts: transcript.pending })
    : Option.none();

export const pendingPartBatches = (tasks: HarnessTasks) =>
  Array.filterMap(Array.fromIterable(HashMap.values(tasks)), pendingPartBatch);

export const commitPartBatch =
  ({ toolCallId, cursor, parts }: HarnessTaskPartsBatch) =>
  (tasks: HarnessTasks) =>
    HashMap.modify(tasks, toolCallId, (task) => ({
      ...task,
      transcript: {
        ...task.transcript,
        pending: Array.filter(task.transcript.pending, (part) => !parts.includes(part)),
        nextCursor: cursor + 1,
      },
    }));
