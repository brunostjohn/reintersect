import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { EntityId, SentenceText, withSafeToolFailure } from "#ai/tools/lib";
import { captureCompletedTodos, TodoToolResultSchema, writeTodos } from "#ai/tools/todoState";

const TodoItem = Schema.Struct({
  id: EntityId.pipe(
    Schema.annotations({
      description:
        "Stable identifier for this item. Reuse the same id across updates so progress tracks correctly.",
    }),
  ),
  title: SentenceText.pipe(
    Schema.annotations({ description: "Short imperative label for the item, a few words." }),
  ),
  description: Schema.optional(
    SentenceText.pipe(
      Schema.annotations({
        description:
          "Optional one-line detail shown under the title. Omit when the title is enough.",
      }),
    ),
  ),
  status: Schema.Literal("pending", "in_progress", "completed"),
});

export const SetTodos = Tool.make("SetTodos", {
  description:
    "Replace your whole todo list for this conversation. Send the COMPLETE list every time: items you omit are removed. Write it once the concrete steps are known, after any investigation or repository setup the work needs, with the first item already in_progress; later use it only to restructure the list. Every item names one specific action on one specific target. For routine progress use AddTodo and MarkTodoDone instead. Keep exactly one item in_progress. People see the list live but cannot edit it.",
  parameters: {
    todos: Schema.Array(TodoItem).pipe(
      Schema.maxItems(50),
      Schema.annotations({ description: "The complete todo list, in execution order." }),
    ),
  },
  success: TodoToolResultSchema,
  failure: Schema.Any,
  dependencies: [PrismaService, AgentConversationContext, AnalyticsService, CurrentUser],
})
  .annotate(Tool.Title, "Set Todos")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const SetTodosLive = Effect.fn("ai.SetTodosLive")(function* ({
  todos,
}: Tool.Parameters<typeof SetTodos>): EffectToolFn<typeof SetTodos> {
  const db = yield* PrismaService;
  const { conversationId, todoSemaphore } = yield* AgentConversationContext;

  const written = yield* todoSemaphore
    .withPermits(1)(
      db
        .$transaction(writeTodos(conversationId, todos))
        .pipe(Effect.tap((persisted) => captureCompletedTodos(conversationId, persisted))),
    )
    .pipe(withSafeToolFailure);

  return { todos: written };
});
