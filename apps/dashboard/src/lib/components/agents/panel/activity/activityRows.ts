import type { ConversationTask, TaskPhase } from "$lib/components/agents/activity/types";
import type {
  ActivityGroups,
  ActivityListItem,
  ActivityRowAction,
  ActivitySection,
  TaskOutputTarget,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order } from "effect";
import {
  isTaskPhaseOngoing,
  runningTasks,
} from "$lib/components/agents/activity/conversationTasks";

const NEWEST_FINISHED_FIRST = Order.reverse(
  Order.combine(
    Order.mapInput(
      Order.number,
      ({ finishedAt, updatedAt }: ConversationTask) => finishedAt ?? updatedAt,
    ),
    Order.mapInput(Order.string, ({ id }: ConversationTask) => id),
  ),
);

const PHASE_LABELS: Readonly<Record<TaskPhase, () => string>> = {
  running: () => m.agents_panel_activity_state_running(),
  stillRunning: () => m.agents_panel_activity_state_still_running(),
  completed: () => m.agents_panel_activity_state_completed(),
  failed: () => m.agents_panel_activity_state_failed(),
  cancelled: () => m.agents_panel_activity_state_cancelled(),
  lost: () => m.agents_panel_activity_state_lost(),
};

export const activityGroups = (tasks: ReadonlyArray<ConversationTask>): ActivityGroups => ({
  running: runningTasks(tasks),
  finished: Array.sort(
    Array.filter(tasks, ({ state }) => state !== "Running"),
    NEWEST_FINISHED_FIRST,
  ),
});

const sectionItems = (section: ActivitySection, tasks: ReadonlyArray<ConversationTask>) =>
  Array.match(tasks, {
    onEmpty: (): ReadonlyArray<ActivityListItem> => [],
    onNonEmpty: (rows): ReadonlyArray<ActivityListItem> => [
      { type: "heading", key: `section:${section}`, section, count: rows.length },
      ...Array.map(rows, (task): ActivityListItem => ({ type: "task", key: task.id, task })),
    ],
  });

export const activityListItems = (groups: ActivityGroups) => [
  ...sectionItems("running", groups.running),
  ...sectionItems("finished", groups.finished),
];

export const taskPhaseLabel = (phase: TaskPhase) => PHASE_LABELS[phase]();

export const taskOutputTarget = (task: ConversationTask): TaskOutputTarget | undefined =>
  Match.value(task.kind).pipe(
    Match.whenOr("BackgroundCommand", "Monitor", (): TaskOutputTarget | undefined => ({
      kind: "taskOutput",
      conversationId: task.conversationId,
      taskId: task.id,
    })),
    Match.when("Command", () =>
      Option.match(Option.fromNullable(task.commandId), {
        onNone: (): TaskOutputTarget => ({
          kind: "taskOutput",
          conversationId: task.conversationId,
          taskId: task.id,
        }),
        onSome: (commandId): TaskOutputTarget => ({
          kind: "commandOutput",
          conversationId: task.conversationId,
          commandId,
        }),
      }),
    ),
    Match.orElse(() => undefined),
  );

export const activityRowAction = (task: ConversationTask): ActivityRowAction => {
  if (task.kind === "Subagent") return "openSubagent";

  return taskOutputTarget(task) === undefined ? "none" : "toggleOutput";
};

export const taskLatestLine = (task: ConversationTask, phase: TaskPhase) => {
  const line = isTaskPhaseOngoing(phase) ? task.activity : (task.summary ?? task.activity);

  return line?.trim().split("\n")[0]?.trim() ?? "";
};

export const outputStreamKey = (target: TaskOutputTarget) =>
  Match.value(target).pipe(
    Match.when({ kind: "taskOutput" }, ({ conversationId, taskId }) =>
      ["task", conversationId, taskId].join(":"),
    ),
    Match.when({ kind: "commandOutput" }, ({ conversationId, commandId }) =>
      ["command", conversationId, commandId].join(":"),
    ),
    Match.exhaustive,
  );
