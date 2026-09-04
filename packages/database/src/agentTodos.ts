export interface AgentConversationTodo {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly status: "pending" | "in_progress" | "completed";
}

export type AgentConversationTodosPayload = ReadonlyArray<AgentConversationTodo>;
