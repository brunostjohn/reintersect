import { PrismaService } from "@reintersect/database";
import { Array, Effect, pipe, Schema } from "effect";

export type TodoList = PrismaJson.AgentConversationTodos;

export const TodoListSchema = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    title: Schema.String,
    description: Schema.optional(Schema.String),
    status: Schema.Literal("pending", "in_progress", "completed"),
  }),
);

export const TodoToolResultSchema = Schema.Struct({
  todos: Schema.optional(TodoListSchema),
  id: Schema.optional(Schema.String),
  note: Schema.optional(Schema.String),
  acknowledged: Schema.optional(Schema.Literal(true)),
});

export const readTodos = Effect.fn("ai.todos.read")(function* (chatId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: chatId },
    select: { todos: true },
  });

  return (conversation?.todos ?? []) as TodoList;
});

export const writeTodos = Effect.fn("ai.todos.write")(function* (chatId: string, todos: TodoList) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.update({
    where: { id: chatId },
    data: { todos: [...todos] },
  });

  return todos;
});

export const promoteNextPending = (todos: TodoList): TodoList => {
  if (Array.some(todos, ({ status }) => status === "in_progress")) return todos;

  const nextPendingIndex = todos.findIndex(({ status }) => status === "pending");

  if (nextPendingIndex === -1) return todos;

  return pipe(
    todos,
    Array.map((todo, index) =>
      index === nextPendingIndex ? { ...todo, status: "in_progress" as const } : todo,
    ),
  );
};

export const clearCompletedTodos = Effect.fn("ai.todos.clearCompleted")(function* (chatId: string) {
  const todos = yield* readTodos(chatId);

  if (todos.length === 0) return;
  if (!Array.every(todos, ({ status }) => status === "completed")) return;

  yield* writeTodos(chatId, []);
});
