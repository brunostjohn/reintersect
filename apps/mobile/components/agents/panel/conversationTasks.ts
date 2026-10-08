import type { AgentTaskKind } from "@reintersect/database/browser";
import type { ConversationTask, TaskElapsedOptions, TaskPhase, TaskPhaseOptions } from "./types";
import { Array, Match, Option, Order, pipe } from "effect";

const RUNNING_KINDS: ReadonlySet<AgentTaskKind> = new Set<AgentTaskKind>([
  "Subagent",
  "BackgroundCommand",
  "Command",
  "RepositorySetup",
  "Monitor",
]);

const TURN_BOUND_KINDS: ReadonlySet<AgentTaskKind> = new Set<AgentTaskKind>([
  "Subagent",
  "BackgroundCommand",
  "Monitor",
]);

const OLDEST_FIRST = Order.combine(
  Order.mapInput(Order.number, ({ startedAt }: ConversationTask) => startedAt),
  Order.mapInput(Order.string, ({ id }: ConversationTask) => id),
);

const NEWEST_FIRST = Order.reverse(OLDEST_FIRST);

export const runningTasks = (tasks: ReadonlyArray<ConversationTask>) =>
  Array.sort(
    Array.filter(tasks, ({ kind, state }) => state === "Running" && RUNNING_KINDS.has(kind)),
    OLDEST_FIRST,
  );

export const tasksById = (tasks: ReadonlyArray<ConversationTask>) =>
  new Map(Array.map(tasks, (task) => [task.id, task] as const));

export const mergeConversationTasks = (
  recent: ReadonlyArray<ConversationTask>,
  running: ReadonlyArray<ConversationTask>,
) => Array.sort(tasksById([...running, ...recent]).values(), NEWEST_FIRST);

export const tasksByToolCallId = (tasks: ReadonlyArray<ConversationTask>) =>
  new Map(
    Array.filterMap(tasks, (task) =>
      Option.map(Option.fromNullable(task.toolCallId), (toolCallId) => [toolCallId, task] as const),
    ),
  );

export const tasksByHarnessAgentId = (tasks: ReadonlyArray<ConversationTask>) =>
  new Map(
    Array.filterMap(Array.sort(tasks, OLDEST_FIRST), (task) =>
      pipe(
        Option.liftPredicate(task, ({ kind }) => kind === "Subagent"),
        Option.flatMapNullable(({ harnessAgentId }) => harnessAgentId),
        Option.map((agentId) => [agentId, task] as const),
      ),
    ),
  );

export const taskPhase = ({ task, turnLive }: TaskPhaseOptions) =>
  Match.value(task.state).pipe(
    Match.when(
      "Running",
      (): TaskPhase => (turnLive || !TURN_BOUND_KINDS.has(task.kind) ? "running" : "stillRunning"),
    ),
    Match.when("Completed", (): TaskPhase => "completed"),
    Match.when("Failed", (): TaskPhase => "failed"),
    Match.when("Cancelled", (): TaskPhase => "cancelled"),
    Match.when("Lost", (): TaskPhase => "lost"),
    Match.exhaustive,
  );

export const isTaskPhaseOngoing = (phase: TaskPhase) =>
  phase === "running" || phase === "stillRunning";

export const taskElapsedMs = ({ task, phase, nowMs }: TaskElapsedOptions) => {
  const endedAt = Match.value(phase).pipe(
    Match.when("running", () => nowMs),
    Match.when("stillRunning", () => task.updatedAt),
    Match.orElse(() => task.finishedAt ?? task.updatedAt),
  );

  return Math.max(0, endedAt - task.startedAt);
};
