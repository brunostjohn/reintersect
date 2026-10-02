import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { TurnUser } from "#ai/agentTurnContext";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { beginCompactionEvent, completeCompactionEvent } from "#ai/compaction/index";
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

const HarnessCompaction = Schema.Struct({
  summary: Schema.String,
  trigger: Schema.optional(Schema.String),
  tokensBefore: Schema.optionalWith(Schema.Number, { default: () => 0 }),
});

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

export interface HarnessCompactionRecorderOptions {
  readonly conversationId: string;
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly replyMessageId: Ref.Ref<string>;
}

export const recordHarnessCompaction = ({
  conversationId,
  kind,
  user,
  replyMessageId,
}: HarnessCompactionRecorderOptions) =>
  Effect.fn("ai.harness.recordCompaction")(function* (output: unknown) {
    const analytics = yield* AnalyticsService;

    const { summary, trigger, tokensBefore } =
      yield* Schema.decodeUnknown(HarnessCompaction)(output);
    const assistantMessageId = yield* Ref.get(replyMessageId);
    const begun = yield* beginCompactionEvent({ conversationId, assistantMessageId });

    if (Option.isNone(begun)) return;

    const { systemEventId, startedAtMs } = begun.value;

    yield* completeCompactionEvent({ systemEventId, startedAtMs, summary, tokensBefore });
    yield* analytics.forSubject(user).capture(
      "agent_conversation_compacted",
      {
        conversation_id: conversationId,
        agent_kind: kind,
        system_event_id: systemEventId,
        outcome: "compacted",
        tokens_before: tokensBefore,
        trigger: trigger === "manual" ? "manual" : "automatic",
        $insert_id: `agent-compaction-${systemEventId}`,
      },
      { timestamp: new Date(startedAtMs) },
    );
  });
