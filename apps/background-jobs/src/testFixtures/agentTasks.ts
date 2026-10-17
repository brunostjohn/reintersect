import type { AgentTaskKind, AgentTaskState } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";

export interface AgentTaskRow {
  readonly id: string;
  readonly conversationId: string;
  readonly kind: AgentTaskKind;
  readonly description: string;
  readonly state: AgentTaskState;
  readonly summary: string | null;
  readonly continuationState: string;
}

export interface AgentTaskFixtureOptions {
  readonly rows?: ReadonlyArray<Record<string, unknown>>;
  readonly updateCount?: number;
  readonly continuationState?: string;
}

export const taskRow = (overrides: Partial<AgentTaskRow> = {}): AgentTaskRow => ({
  id: "task-1",
  conversationId: "conversation-1",
  kind: "Command",
  description: "pnpm build",
  state: "Failed",
  summary: "Command exited with code 1.",
  continuationState: "AwaitingCompletion",
  ...overrides,
});

export const agentTaskFixture = ({
  rows = [],
  updateCount = 1,
  continuationState = "AwaitingCompletion",
}: AgentTaskFixtureOptions = {}) => {
  const creates: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  const queries: Array<Record<string, unknown>> = [];
  const systemEvents: Array<Record<string, unknown>> = [];
  const layer = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationTask: {
      create: ({ data }: { readonly data: Record<string, unknown> }) =>
        Effect.sync(() => {
          creates.push(data);

          return { ...data, id: "task-1" };
        }),
      findMany: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          queries.push(request);

          return rows;
        }),
      findUniqueOrThrow: () => Effect.succeed(taskRow({ continuationState })),
      update: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          updates.push(request);

          return {};
        }),
      updateMany: (request: Record<string, unknown>) =>
        Effect.sync(() => {
          updates.push(request);

          return { count: updateCount };
        }),
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(null),
      create: () => Effect.succeed({}),
    },
    memberAgentConversationSystemEvent: {
      create: ({ data }: { readonly data: Record<string, unknown> }) =>
        Effect.sync(() => {
          systemEvents.push(data);

          return { id: "system-event-1" };
        }),
    },
    $queryRaw: () => Effect.succeed([{ created: 0 }]),
    memberAgentConversationState: {
      updateMany: () => Effect.succeed({ count: 1 }),
    },
  } as unknown as PrismaService);

  return { creates, layer, queries, systemEvents, updates };
};
