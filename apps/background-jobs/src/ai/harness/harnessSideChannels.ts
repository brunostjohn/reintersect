import type { TurnUser } from "#ai/agentTurnContext";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import { captureCompletedTodos, writeTodos } from "#ai/tools/todoState";

const TODO_ID_LENGTH = 16;

const TodoStatus = Schema.Literal("pending", "in_progress", "completed");

const HarnessTodos = Schema.Struct({
  todos: Schema.Array(Schema.Struct({ content: Schema.String, status: TodoStatus })),
});

const CodexPlan = Schema.Struct({
  plan: Schema.Array(Schema.Struct({ step: Schema.String, status: TodoStatus })),
});

const CodexPlanTodos = Schema.transform(CodexPlan, HarnessTodos, {
  strict: true,
  decode: ({ plan }) => ({
    todos: Array.map(plan, ({ step, status }) => ({ content: step, status })),
  }),
  encode: ({ todos }) => ({
    plan: Array.map(todos, ({ content, status }) => ({ step: content, status })),
  }),
});

const HarnessTodoList = Schema.Union(HarnessTodos, CodexPlanTodos);

const HarnessTodoWrite = Schema.Union(HarnessTodoList, Schema.parseJson(HarnessTodoList));

type HarnessTodo = (typeof HarnessTodos.Type)["todos"][number];

const todoId = (content: string, repeat: number) => {
  const digest = createHash("sha256").update(content).digest("hex").slice(0, TODO_ID_LENGTH);

  return repeat === 0 ? `harness-${digest}` : `harness-${digest}-${repeat}`;
};

const harnessTodoList = (todos: ReadonlyArray<HarnessTodo>) =>
  Array.map(todos, ({ content, status }, index) => ({
    id: todoId(
      content,
      Array.filter(todos.slice(0, index), (earlier) => earlier.content === content).length,
    ),
    title: content,
    status,
  }));

export interface HarnessTodoWriterOptions {
  readonly conversationId: string;
  readonly user: TurnUser;
  readonly todoSemaphore: Effect.Semaphore;
}

export const writeHarnessTodos = ({
  conversationId,
  user,
  todoSemaphore,
}: HarnessTodoWriterOptions) =>
  Effect.fn("ai.harness.writeTodos")(
    function* (input: unknown) {
      const db = yield* PrismaService;

      const { todos } = yield* Schema.decodeUnknown(HarnessTodoWrite)(input);

      yield* todoSemaphore.withPermits(1)(
        db
          .$transaction(writeTodos(conversationId, harnessTodoList(todos)))
          .pipe(Effect.tap((written) => captureCompletedTodos(conversationId, written))),
      );
    },
    Effect.provideService(CurrentUser, user),
  );
