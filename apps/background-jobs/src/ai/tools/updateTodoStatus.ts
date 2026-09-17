import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, pipe, Schema } from "effect";
import { AgentConversationContext, requireConversationId } from "#ai/tools/conversationContext";
import { EntityId, withSafeToolFailure } from "#ai/tools/lib";
import {
  captureCompletedTodos,
  promoteNextPending,
  readTodos,
  TodoToolResultSchema,
  writeTodos,
} from "#ai/tools/todoState";

const TodoStatus = Schema.Literal("pending", "in_progress", "completed");

export const UpdateTodoStatus = Tool.make("UpdateTodoStatus", {
  description:
    "Change the status of one existing todo without resending the whole list. Use it to reopen a completed item as pending or in_progress, or to switch which item is in_progress. Exactly one item stays in_progress: starting an item demotes the previous active item to pending, and completing or reopening the active item promotes the next pending one. To finish the active item, MarkTodoDone is the shorter call.",
  parameters: {
    id: Schema.propertySignature(EntityId).annotations({
      description: "The id of the todo to update, as sent to SetTodos or returned by AddTodo.",
    }),
    status: TodoStatus.pipe(
      Schema.annotations({ description: "The status the todo should have from now on." }),
    ),
  },
  success: TodoToolResultSchema,
  failure: Schema.Any,
  dependencies: [PrismaService, AgentConversationContext, AnalyticsService, CurrentUser],
})
  .annotate(Tool.Title, "Update Todo Status")
  .annotate(InvocationStatus, { invoking: "Updating a todo", invoked: "Updated a todo" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const UpdateTodoStatusLive = Effect.fn("ai.UpdateTodoStatusLive")(function* ({
  id,
  status,
}: Tool.Parameters<typeof UpdateTodoStatus>): EffectToolFn<typeof UpdateTodoStatus> {
  const db = yield* PrismaService;
  const { todoSemaphore } = yield* AgentConversationContext;

  const conversationId = yield* requireConversationId;

  return yield* todoSemaphore
    .withPermits(1)(
      db
        .$transaction(
          Effect.gen(function* () {
            const todos = yield* readTodos(conversationId);

            if (!Array.some(todos, (todo) => todo.id === id)) {
              return { todos, note: "No todo with that id exists; the list is unchanged." };
            }

            const written = yield* writeTodos(
              conversationId,
              promoteNextPending(
                pipe(
                  todos,
                  Array.map((todo) => {
                    if (todo.id === id) return { ...todo, status };
                    if (status === "in_progress" && todo.status === "in_progress") {
                      return { ...todo, status: "pending" as const };
                    }

                    return todo;
                  }),
                ),
              ),
            );

            return { todos: written };
          }),
        )
        .pipe(Effect.tap(({ todos }) => captureCompletedTodos(conversationId, todos))),
    )
    .pipe(withSafeToolFailure);
});
