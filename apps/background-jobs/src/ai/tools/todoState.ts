import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, Order, pipe, Schema } from "effect";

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

const readTodoState = Effect.fn("ai.todos.readState")(function* (chatId: string) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: chatId },
    select: conversationTurnStateSelect,
  });

  return Option.map(Option.fromNullable(conversation), conversationTurnState);
});

export const readTodos = Effect.fn("ai.todos.read")(function* (chatId: string) {
  const current = yield* readTodoState(chatId);

  return Option.match(current, {
    onNone: (): TodoList => [],
    onSome: ({ todos }) => (todos ?? []) as TodoList,
  });
});

export const writeTodos = Effect.fn("ai.todos.write")(function* (chatId: string, todos: TodoList) {
  const current = yield* readTodoState(chatId);
  const itemIds = (items: TodoList) =>
    Array.sort(
      items.map(({ id }) => id),
      Order.string,
    );
  const sameVersion = Option.exists(
    current,
    (state) =>
      Boolean(state.todoListVersion) &&
      JSON.stringify(itemIds((state.todos ?? []) as TodoList)) === JSON.stringify(itemIds(todos)),
  );

  yield* updateConversationState({
    conversationId: chatId,
    data: {
      todos: [...todos],
      ...(!sameVersion ? { todoListVersion: createId(), todoListCompletedAt: null } : {}),
    },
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

export const captureCompletedTodos = Effect.fn("ai.todos.captureCompleted")(function* (
  conversationId: string,
  todos: TodoList,
) {
  const analytics = yield* AnalyticsService;
  const user = yield* CurrentUser;

  if (todos.length === 0 || !Array.every(todos, ({ status }) => status === "completed")) return;

  yield* Effect.gen(function* () {
    const current = yield* readTodoState(conversationId);
    const version = Option.flatMapNullable(current, (state) =>
      state.todoListCompletedAt === null ? state.todoListVersion : null,
    );

    if (Option.isNone(version)) return;

    const completedAt = new Date(yield* Clock.currentTimeMillis);
    const claimed = yield* updateConversationState({
      conversationId,
      where: {
        todoListVersion: version.value,
        todoListCompletedAt: null,
        todos: { equals: todos.map((todo) => ({ ...todo })) },
      },
      data: { todoListCompletedAt: completedAt },
    });

    if (claimed === 0) return;

    yield* analytics.forSubject(user).capture(
      "agent_todo_list_completed",
      {
        conversation_id: conversationId,
        todo_list_version: version.value,
        todo_count: todos.length,
        $insert_id: `agent-todos-${conversationId}-${version.value}`,
      },
      { timestamp: completedAt },
    );
  }).pipe(Effect.catchAllCause(() => Effect.void));
});
