import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { AgentConversationContext, requireConversationId } from "#ai/tools/conversationContext";
import { SentenceText, withSafeToolFailure } from "#ai/tools/lib";
import { readTodos, TodoToolResultSchema, writeTodos } from "#ai/tools/todoState";

export const AddTodo = Tool.make("AddTodo", {
  description:
    "Append one new item to your todo list for this conversation. Use it when new work appears while you are already working through your todo list. The item starts as pending; the result carries its minted id and the current list.",
  parameters: {
    title: Schema.propertySignature(SentenceText).annotations({
      description: "Short imperative label for the item, a few words.",
    }),
    description: Schema.optional(SentenceText).annotations({
      description: "Optional one-line detail shown under the title. Omit when the title is enough.",
    }),
  },
  success: TodoToolResultSchema,
  failure: Schema.Any,
  dependencies: [PrismaService, AgentConversationContext],
})
  .annotate(Tool.Title, "Add Todo")
  .annotate(InvocationStatus, { invoking: "Adding a todo", invoked: "Added a todo" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const AddTodoLive = Effect.fn("ai.AddTodoLive")(function* ({
  title,
  description,
}: Tool.Parameters<typeof AddTodo>): EffectToolFn<typeof AddTodo> {
  const db = yield* PrismaService;
  const { todoSemaphore } = yield* AgentConversationContext;

  const conversationId = yield* requireConversationId;

  const id = createId();
  const written = yield* todoSemaphore
    .withPermits(1)(
      db.$transaction(
        Effect.gen(function* () {
          const todos = yield* readTodos(conversationId);

          return yield* writeTodos(conversationId, [
            ...todos,
            { id, title, description, status: "pending" as const },
          ]);
        }),
      ),
    )
    .pipe(withSafeToolFailure);

  return { id, todos: written };
});
