import type { AgentTaskKind } from "@reintersect/database/browser";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ConversationTask = QueryResultType<typeof queries.ai.conversationTasks>[number];

export type TaskPhase = "running" | "stillRunning" | "completed" | "failed" | "cancelled" | "lost";

export interface ConversationActivityInputs {
  readonly conversationId: string | undefined;
  readonly turnLive: boolean;
  readonly enabled?: boolean;
}

export interface TaskPhaseOptions {
  readonly task: Pick<ConversationTask, "state" | "kind">;
  readonly turnLive: boolean;
}

export interface TaskElapsedOptions {
  readonly task: Pick<ConversationTask, "startedAt" | "finishedAt" | "updatedAt">;
  readonly phase: TaskPhase;
  readonly nowMs: number;
}

export interface TaskLookupOptions {
  readonly toolCallId: string;
  readonly kind: AgentTaskKind;
}

export interface ActivityNavigation {
  readonly openSubagent?: (taskId: string) => void;
  readonly showOutput?: (taskId: string) => void;
  readonly attachTerminal?: (taskId: string) => void;
}

export type TaskActionKey = keyof ActivityNavigation;

export interface TaskAction {
  readonly key: TaskActionKey;
  readonly run: () => void;
}
