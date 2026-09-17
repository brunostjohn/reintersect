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

export const MarkTodoDone = Tool.make("MarkTodoDone", {
  description:
    "Mark one todo as completed the moment you finish it. Never wait and batch completions at the end of the turn. When nothing is left in_progress afterwards, the first pending item is promoted to in_progress automatically, so one call per finished item keeps the list current.",
  parameters: {
    id: Schema.propertySignature(EntityId).annotations({
      description:
        "The id of the todo you just finished, as sent to SetTodos or returned by AddTodo.",
    }),
  },
  success: TodoToolResultSchema,
  failure: Schema.Any,
  dependencies: [PrismaService, AgentConversationContext, AnalyticsService, CurrentUser],
})
  .annotate(Tool.Title, "Mark Todo Done")
  .annotate(InvocationStatus, { invoking: "Checking off a todo", invoked: "Checked off a todo" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const MarkTodoDoneLive = Effect.fn("ai.MarkTodoDoneLive")(function* ({
  id,
}: Tool.Parameters<typeof MarkTodoDone>): EffectToolFn<typeof MarkTodoDone> {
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
                  Array.map((todo) =>
                    todo.id === id ? { ...todo, status: "completed" as const } : todo,
                  ),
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
