import { m } from "@reintersect/copy/messages";

export interface QueuePanelPresenceInputs {
  readonly queueCount: number;
  readonly todoCount: number;
  readonly compact?: boolean;
  readonly unavailable?: boolean;
}

export interface QueuePanelPresence {
  readonly showQueue: boolean;
  readonly showTodos: boolean;
  readonly sectioned: boolean;
  readonly visible: boolean;
}

export const resolveQueuePanelPresence = ({
  queueCount,
  todoCount,
  compact = false,
  unavailable = false,
}: QueuePanelPresenceInputs): QueuePanelPresence => {
  const showQueue = queueCount > 0;
  const showTodos = todoCount > 0;
  const visible = showQueue || showTodos || unavailable;

  return {
    showQueue,
    showTodos,
    sectioned: (showQueue && showTodos) || (compact && visible),
    visible,
  };
};

interface DisplayTodo {
  readonly status: "pending" | "in_progress" | "completed";
}

export const sortTodosForDisplay = <T extends DisplayTodo>(todos: readonly T[]): readonly T[] => {
  const completed = todos.filter((todo) => todo.status === "completed");

  if (completed.length === 0) return todos;

  return [...todos.filter((todo) => todo.status !== "completed"), ...completed];
};

export type QueuePauseReason = "error" | "stopped";

export interface QueuePauseInputs {
  readonly queueCount: number;
  readonly queuePausedAt: number | null;
  readonly hasError: boolean;
}

export const resolveQueuePauseReason = ({
  queueCount,
  queuePausedAt,
  hasError,
}: QueuePauseInputs): QueuePauseReason | null => {
  if (queueCount === 0 || queuePausedAt === null) return null;

  return hasError ? "error" : "stopped";
};

export const QUEUE_PAUSE_HINTS: Record<QueuePauseReason, string> = {
  error: m.agents_queue_paused_after_error(),
  stopped: m.agents_queue_paused(),
};
