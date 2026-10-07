import type { AgentCodingCommandState, AgentTaskKind, AgentTaskState } from "@reintersect/database";
import { AGENT_TASK_COMPLETED_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { Array, Clock, Effect } from "effect";
import { appendConversationSystemEvent } from "#exports/services/conversationSystemEvents";

export const AGENT_TASK_SUMMARY_LIMIT = 4096;
export const AGENT_TASK_DESCRIPTION_LIMIT = 200;
export const SANDBOX_STOPPED_SUMMARY = "The sandbox stopped before setup finished.";

const AGENT_TASK_LIST_LIMIT = 50;

const AGENT_TASK_KIND_LABELS = {
  Command: "command",
  RepositorySetup: "repository setup",
  Subagent: "subagent",
  BackgroundCommand: "background command",
  Monitor: "monitor",
} as const satisfies Record<AgentTaskKind, string>;

const AGENT_TASK_SNAPSHOT_KINDS = {
  Command: "command",
  RepositorySetup: "repositorySetup",
  Subagent: "subagent",
  BackgroundCommand: "backgroundCommand",
  Monitor: "monitor",
} as const satisfies Record<AgentTaskKind, string>;

export const AGENT_TASK_SNAPSHOT_KIND_LABELS = {
  command: "command",
  repositorySetup: "repository setup",
  subagent: "subagent",
  backgroundCommand: "background command",
  monitor: "monitor",
} as const satisfies Record<(typeof AGENT_TASK_SNAPSHOT_KINDS)[AgentTaskKind], string>;

export type AgentTaskContinuationStart = "AwaitingCompletion" | "Disabled";

export type TerminalAgentTaskState = Exclude<AgentTaskState, "Running">;

export type TerminalCodingCommandState = Extract<
  AgentCodingCommandState,
  "Completed" | "Failed" | "Cancelled" | "TimedOut" | "OutputLimitExceeded" | "Lost"
>;

export interface CreateAgentTaskOptions {
  readonly conversationId: string;
  readonly kind: AgentTaskKind;
  readonly description: string;
  readonly initiatedByMemberId: string;
  readonly commandId?: string;
  readonly repositoryId?: string;
  readonly continuation: AgentTaskContinuationStart;
  readonly startedAt: Date;
}

export interface UpdateAgentTaskSummaryOptions {
  readonly taskId: string;
  readonly summary: string;
}

export interface MarkAgentTaskTerminalOptions {
  readonly taskId: string;
  readonly state: TerminalAgentTaskState;
  readonly summary?: string;
}

export interface ListAgentTasksOptions {
  readonly conversationId: string;
  readonly taskIds?: ReadonlyArray<string>;
  readonly states?: ReadonlyArray<AgentTaskState>;
}

export interface AgentTaskCompletedEventSource {
  readonly id: string;
  readonly kind: AgentTaskKind;
  readonly description: string;
  readonly state: AgentTaskState;
  readonly summary: string | null;
}

export interface AgentTaskSnapshotRow extends AgentTaskCompletedEventSource {
  readonly commandId: string | null;
  readonly repository: { readonly githubRepositoryId: string } | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export const renderAgentTaskCompletedEvent = ({
  id,
  kind,
  description,
  state,
  summary,
}: AgentTaskCompletedEventSource) => {
  const headline = `Task ${id} (${AGENT_TASK_KIND_LABELS[kind]}: ${description}) finished with state ${state}.`;

  return summary === null ? headline : `${headline}\n${summary}`;
};

export const agentTaskStateLabel = (state: AgentTaskState) =>
  state.toLowerCase() as Lowercase<AgentTaskState>;

export const agentTaskSnapshot = (row: AgentTaskSnapshotRow) => ({
  taskId: row.id,
  kind: AGENT_TASK_SNAPSHOT_KINDS[row.kind],
  description: row.description,
  state: agentTaskStateLabel(row.state),
  summary: row.summary ?? undefined,
  commandId: row.commandId ?? undefined,
  repositoryId: row.repository?.githubRepositoryId,
  startedAt: row.startedAt.toISOString(),
  finishedAt: row.finishedAt?.toISOString(),
});

export const createAgentTask = Effect.fn("agentTasks.create")(function* ({
  conversationId,
  kind,
  description,
  initiatedByMemberId,
  commandId,
  repositoryId,
  continuation,
  startedAt,
}: CreateAgentTaskOptions) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationTask.create({
    data: {
      conversationId,
      kind,
      description: description.slice(0, AGENT_TASK_DESCRIPTION_LIMIT),
      initiatedByMemberId,
      commandId,
      repositoryId,
      continuationState: continuation,
      startedAt,
    },
  });
});

export const updateAgentTaskSummary = Effect.fn("agentTasks.updateSummary")(function* ({
  taskId,
  summary,
}: UpdateAgentTaskSummaryOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask
    .updateMany({
      where: { id: taskId, state: "Running" },
      data: { summary: summary.slice(0, AGENT_TASK_SUMMARY_LIMIT) },
    })
    .pipe(Effect.asVoid);
});

export const markAgentTaskTerminal = Effect.fn("agentTasks.markTerminal")(function* ({
  taskId,
  state,
  summary,
}: MarkAgentTaskTerminalOptions) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.$transaction(
    Effect.gen(function* () {
      const transitioned = yield* db.memberAgentConversationTask.updateMany({
        where: { id: taskId, state: "Running" },
        data: {
          state,
          finishedAt,
          ...(summary !== undefined && { summary: summary.slice(0, AGENT_TASK_SUMMARY_LIMIT) }),
        },
      });

      if (transitioned.count === 0) return;

      const task = yield* db.memberAgentConversationTask.findUniqueOrThrow({
        where: { id: taskId },
      });

      if (task.continuationState !== "AwaitingCompletion") return;

      yield* db.memberAgentConversationTask.update({
        where: { id: taskId },
        data: { continuationState: "Pending" },
      });
      yield* appendConversationSystemEvent({
        conversationId: task.conversationId,
        kind: AGENT_TASK_COMPLETED_SYSTEM_EVENT_KIND,
        data: { summary: renderAgentTaskCompletedEvent(task), taskId },
      });
    }),
  );
});

export const listAgentTasks = Effect.fn("agentTasks.list")(function* ({
  conversationId,
  taskIds,
  states,
}: ListAgentTasksOptions) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationTask.findMany({
    where: {
      conversationId,
      ...(taskIds !== undefined && { id: { in: [...taskIds] } }),
      ...(states !== undefined && { state: { in: [...states] } }),
    },
    include: { repository: { select: { githubRepositoryId: true } } },
    orderBy: { startedAt: "desc" },
    take: AGENT_TASK_LIST_LIMIT,
  });
});

export const agentTaskSnapshots = (options: ListAgentTasksOptions) =>
  listAgentTasks(options).pipe(Effect.map(Array.map(agentTaskSnapshot)));
