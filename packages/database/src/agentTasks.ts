export const AGENT_TASK_COMPLETED_SYSTEM_EVENT_KIND = "agent-task-completed";

export interface AgentTaskCompletedPayload {
  readonly summary: string;
  readonly taskId: string;
}
