import type { AgentTaskKind } from "@reintersect/database/browser";
import type {
  ActivityListItem,
  ActivityRowAction,
  ActivitySection,
  ConversationTask,
  TaskOutputTarget,
  TaskPhase,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order } from "effect";
import { isTaskPhaseOngoing, runningTasks } from "./conversationTasks";

const SECOND_MS = 1000;

const SENTENCE_START = /^\p{Lu}\p{Ll}/u;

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

const TASK_KIND_NAMES: Readonly<Record<AgentTaskKind, () => string>> = {
  Subagent: () => m.agents_panel_subagent_label(),
  BackgroundCommand: () => m.agents_panel_activity_kind_background_command(),
  Command: () => m.agents_panel_activity_kind_command(),
  RepositorySetup: () => m.agents_panel_activity_kind_repository_setup(),
  Monitor: () => m.agents_panel_activity_kind_monitor(),
};

export const SECTION_TITLES: Readonly<Record<ActivitySection, () => string>> = {
  running: () => m.agents_panel_activity_running_heading(),
  finished: () => m.agents_panel_activity_finished_heading(),
};

const sentenceCase = (text: string) =>
  SENTENCE_START.test(text) ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;

export const taskName = (task: Pick<ConversationTask, "kind" | "description">) => {
  const description = task.description.trim();

  if (description === "") return TASK_KIND_NAMES[task.kind]();

  return task.kind === "Monitor"
    ? m.agents_panel_activity_watching({ description: sentenceCase(description) })
    : description;
};

export const activityListItems = (tasks: ReadonlyArray<ConversationTask>) => {
  const sectionItems = (section: ActivitySection, rows: ReadonlyArray<ConversationTask>) =>
    Array.match(rows, {
      onEmpty: (): ReadonlyArray<ActivityListItem> => [],
      onNonEmpty: (nonEmpty): ReadonlyArray<ActivityListItem> => [
        { type: "heading", key: `section:${section}`, section, count: nonEmpty.length },
        ...Array.map(nonEmpty, (task): ActivityListItem => ({ type: "task", key: task.id, task })),
      ],
    });
  const finished = Array.sort(
    Array.filter(tasks, ({ state }) => state !== "Running"),
    NEWEST_FINISHED_FIRST,
  );

  return [...sectionItems("running", runningTasks(tasks)), ...sectionItems("finished", finished)];
};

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

export const formatElapsed = (elapsedMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / SECOND_MS));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (totalSeconds < 60) return m.common_time_seconds_compact({ seconds: totalSeconds });
  if (seconds === 0) return m.common_time_minutes_compact({ minutes });

  return m.common_time_minutes_seconds_compact({ minutes, seconds });
};
