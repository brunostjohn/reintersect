import type { Milestone } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { assembleAssistantMessageRow } from "@reintersect/database/agentTranscript/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { AnalyticsService, Composio, RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Either, Fiber, Layer, Option, TestClock } from "effect";
import { AddJobError } from "#exports/errors/index";
import {
  GenerationScheduler,
  type ScheduleGenerationOptions,
} from "#services/generationScheduling";
import { MarketingScheduling } from "#services/marketingScheduling";
import { WatchConnection } from "./watchConnection";

const CHAT_ID = "chat_1";
const MESSAGE_ID = "msg_1";
const TOOL_CALL_ID = "call_1";
const TURN_EVENT = { id: "01JAAAAAAAAAAAAAAAAAAAAAAA", sortPath: "01JAAAAAAAAAAAAAAAAAAAAAAA" };

const payload = {
  memberId: "member_1",
  chatId: CHAT_ID,
  messageId: MESSAGE_ID,
  toolCallId: TOOL_CALL_ID,
  connectedAccountId: "ca_1",
  toolkitSlug: "linear",
  watchId: "watch_1",
};

const messageWith = (state: "input-available" | "output-available") =>
  ({
    id: MESSAGE_ID,
    role: "assistant",
    parts: [
      { type: "text", text: "Let me connect Linear." },
      {
        type: "tool-createConnection",
        toolCallId: TOOL_CALL_ID,
        state,
        input: { toolkitSlug: "linear", purpose: "Read your assigned issues" },
        ...(state === "output-available"
          ? { output: { toolkitSlug: "linear", outcome: "cancelled" } }
          : {}),
      },
    ],
  }) as unknown as AgentUIMessage;

interface HarnessOptions {
  status?: string;
  partState?: "input-available" | "output-available";
  modelId?: string | null;
  lockHeld?: boolean;
  messageInAnotherConversation?: boolean;
  scheduleFails?: boolean;
  paused?: boolean;
}

interface ActivationRecord {
  readonly milestone: Milestone;
  readonly userId: string;
}

interface GenerationRequest {
  readonly chatId: string;
  readonly generationRequestedAt: Date | null;
  readonly generationRequestedById: string | null;
}

interface GenerationRequestUpdate {
  readonly where: { readonly id: string };
  readonly data: Omit<GenerationRequest, "chatId">;
}

interface Harness {
  readonly gate: { paused: boolean };
  readonly layer: Layer.Layer<
    | AnalyticsService
    | Composio
    | PrismaService
    | RedisClientService
    | GenerationScheduler
    | MarketingScheduling
  >;
  readonly scheduled: ScheduleGenerationOptions[];
  readonly persisted: AgentUIMessage[];
  readonly unlocked: string[];
  readonly passed: string[];
  readonly captured: string[];
  readonly activations: ActivationRecord[];
  readonly requests: GenerationRequest[];
  readonly order: string[];
  readonly pollCount: () => number;
}

const harness = ({
  status = "ACTIVE",
  partState = "input-available",
  modelId = "gpt-5",
  lockHeld = false,
  messageInAnotherConversation = false,
  scheduleFails = false,
  paused = false,
}: HarnessOptions = {}): Harness => {
  const scheduled: ScheduleGenerationOptions[] = [];
  const persisted: AgentUIMessage[] = [];
  const unlocked: string[] = [];
  const passed: string[] = [];
  const captured: string[] = [];
  const activations: ActivationRecord[] = [];
  const requests: GenerationRequest[] = [];
  const order: string[] = [];

  const gate = { paused };
  const stored = transcriptRows({
    conversationId: CHAT_ID,
    parentEvent: TURN_EVENT,
    message: messageWith(partState),
    settled: true,
  });
  const tiers = {
    segments: new Map(stored.segments.map((row) => [row.id, row] as const)),
    items: new Map(stored.items.map((row) => [row.id, row] as const)),
    details: new Map(stored.details.map((row) => [row.itemId, row] as const)),
  };
  const store = { polls: 0 };
  const fromDb = <Row extends Record<string, unknown>>(row: Row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, value === Prisma.DbNull ? null : value]),
    );
  const storedMessage = () =>
    Either.getOrThrow(
      assembleAssistantMessageRow({
        id: MESSAGE_ID,
        message: { id: MESSAGE_ID, role: "assistant", parts: [] },
        segments: [...tiers.segments.values()],
        items: [...tiers.items.values()].map((item) => ({
          ...item,
          detail: tiers.details.get(item.id) ?? null,
        })),
      }),
    ) as unknown as AgentUIMessage;

  const layer = Layer.mergeAll(
    Layer.succeed(Composio, {
      connectedAccounts: {
        get: () =>
          Effect.sync(() => {
            store.polls += 1;

            return { status };
          }),
        list: () => Effect.succeed({ items: [] }),
      },
    } as unknown as Composio),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string) => Effect.sync(() => void captured.push(event)),
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
    Layer.succeed(PrismaService, {
      member: {
        findUnique: () => Effect.succeed({ userId: "user_1", organizationId: "org_1" }),
      },
      memberAgentConversation: {
        findUnique: () =>
          Effect.succeed({
            id: CHAT_ID,
            conversationType: "codex",
            modelProvider: "OpenAICodex",
            modelId,
            reasoningEffort: null,
          }),
      },
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversationState: {
        updateMany: ({ where, data }: GenerationRequestUpdate) =>
          Effect.sync(() => {
            requests.push({ chatId: where.id, ...data });
            order.push("requested");

            return { count: 1 };
          }),
      },
      memberAgentConversationEvent: {
        findFirst: ({ where }: { where: { conversationId: string } }) =>
          Effect.succeed(
            messageInAnotherConversation || where.conversationId !== CHAT_ID
              ? null
              : { ...TURN_EVENT, assistantMessage: { completedAt: new Date(0) } },
          ),
        createMany: ({ data }: { data: ReadonlyArray<unknown> }) =>
          Effect.succeed({ count: data.length }),
      },
      memberAgentConversationAssistantMessage: {
        findFirstOrThrow: () =>
          Effect.succeed({
            id: MESSAGE_ID,
            message: { id: MESSAGE_ID, role: "assistant", parts: [] },
            segments: [...tiers.segments.values()],
            items: [...tiers.items.values()].map((item) => ({
              ...item,
              detail: tiers.details.get(item.id) ?? null,
            })),
          }),
        updateMany: () =>
          Effect.sync(() => {
            persisted.push(storedMessage());

            return { count: 1 };
          }),
      },
      memberAgentConversationAssistantSegment: {
        findMany: () => Effect.succeed([...tiers.segments.values()]),
        createMany: ({ data }: { data: ReadonlyArray<{ id: string }> }) =>
          Effect.sync(() => {
            for (const row of data) tiers.segments.set(row.id, fromDb(row) as never);

            return { count: data.length };
          }),
        update: ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
          Effect.sync(() => {
            tiers.segments.set(where.id, {
              ...tiers.segments.get(where.id),
              ...fromDb(data),
            } as never);

            return { id: where.id };
          }),
        deleteMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
          Effect.sync(() => {
            for (const id of where.id.in) tiers.segments.delete(id);

            return { count: where.id.in.length };
          }),
      },
      memberAgentConversationAssistantItem: {
        findMany: () => Effect.succeed([...tiers.items.values()]),
        createMany: ({ data }: { data: ReadonlyArray<{ id: string }> }) =>
          Effect.sync(() => {
            for (const row of data) tiers.items.set(row.id, row as never);

            return { count: data.length };
          }),
        update: ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
          Effect.sync(() => {
            tiers.items.set(where.id, { ...tiers.items.get(where.id), ...data } as never);

            return { id: where.id };
          }),
        deleteMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
          Effect.sync(() => {
            for (const id of where.id.in) tiers.items.delete(id);

            return { count: where.id.in.length };
          }),
      },
      memberAgentConversationAssistantItemDetail: {
        findMany: () =>
          Effect.succeed(
            [...tiers.details.values()].map((row) => ({ ...row, item: { output: null } })),
          ),
        createMany: ({ data }: { data: ReadonlyArray<{ itemId: string }> }) =>
          Effect.sync(() => {
            for (const row of data) tiers.details.set(row.itemId, row as never);

            return { count: data.length };
          }),
        update: ({ where, data }: { where: { itemId: string }; data: Record<string, unknown> }) =>
          Effect.sync(() => {
            tiers.details.set(where.itemId, {
              ...tiers.details.get(where.itemId),
              ...data,
            } as never);

            return { itemId: where.itemId };
          }),
      },
      $transaction: (effect: Effect.Effect<unknown>) => effect,
    } as unknown as PrismaService),
    Layer.succeed(RedisClientService, {
      get: () => Effect.sync(() => (gate.paused ? "1" : null)),
      synchronizedMutex: (id: string) => ({
        unsafeLock: lockHeld
          ? Effect.fail(new MutexLockAlreadyHeldError({ id, message: "held" }))
          : Effect.void,
        unlock: Effect.sync(() => unlocked.push(id)),
        passLock: (unlockId: string) => Effect.sync(() => passed.push(unlockId)),
      }),
      synchronizedFiberInterrupt: () => ({ attachFiber: () => Effect.void }),
    } as unknown as RedisClientService),
    Layer.succeed(GenerationScheduler, {
      scheduleGeneration: (options: ScheduleGenerationOptions) =>
        scheduleFails
          ? Effect.fail(new AddJobError({ jobId: "run-generation", originalError: Option.none() }))
          : Effect.sync(() => {
              scheduled.push(options);
              order.push("scheduled");
            }),
      resumeGeneration: () => Effect.void,
    }),
    Layer.succeed(MarketingScheduling, {
      scheduleActivation: (milestone: Milestone, userId: string) =>
        Effect.sync(() => {
          activations.push({ milestone, userId });
        }),
    }),
  );

  return {
    gate,
    layer,
    scheduled,
    persisted,
    unlocked,
    passed,
    captured,
    activations,
    requests,
    order,
    pollCount: () => store.polls,
  };
};

const resolvedPart = (message: AgentUIMessage | undefined) =>
  message?.parts.find((part) => part.type === "tool-createConnection") as unknown as
    | { state: string; output: { outcome: string; reason?: string } }
    | undefined;

describe("WatchConnection", () => {
  it.effect("answers the prompt and resumes generation once the account is active", () => {
    const { layer, scheduled, persisted, passed, captured, activations } = harness();

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(captured).toEqual(["agent_client_tool_resolved", "connection_created"]);
          expect(persisted).toHaveLength(1);
          expect(resolvedPart(persisted[0])).toMatchObject({
            state: "output-available",
            output: { toolkitSlug: "linear", outcome: "connected" },
          });

          expect(scheduled).toHaveLength(1);
          expect(scheduled[0]).toMatchObject({
            chatId: CHAT_ID,
            conversationType: "codex",
            memberId: payload.memberId,
            modelId: "gpt-5",
            unlockId: passed[0],
          });
          expect(scheduled[0]?.newUiMessage).toEqual(persisted[0]);

          expect(activations).toEqual([{ milestone: "connectorConnected", userId: "user_1" }]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("retains the pending connection answer while maintenance pauses acceptance", () => {
    const fixture = harness({ paused: true });

    return Effect.gen(function* () {
      const fiber = yield* WatchConnection.run(payload, Option.none()).pipe(Effect.fork);

      yield* TestClock.adjust("2 seconds");
      expect(fixture.persisted).toHaveLength(0);
      expect(fixture.scheduled).toHaveLength(0);
      fixture.gate.paused = false;
      yield* TestClock.adjust("2 seconds");
      yield* Fiber.join(fiber);
      expect(fixture.persisted).toHaveLength(1);
      expect(fixture.scheduled).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("marks the conversation as requesting a generation before scheduling it", () => {
    const { layer, requests, order } = harness();

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(requests).toHaveLength(1);
          expect(requests[0]?.chatId).toBe(CHAT_ID);
          expect(requests[0]?.generationRequestedAt).toBeInstanceOf(Date);
          expect(requests[0]?.generationRequestedById).toBe(payload.memberId);

          expect(order).toEqual(["requested", "scheduled"]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("leaves a prompt the browser already answered untouched", () => {
    const { layer, scheduled, persisted, unlocked } = harness({ partState: "output-available" });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(persisted).toEqual([]);
          expect(scheduled).toEqual([]);
          expect(unlocked).toEqual([CHAT_ID]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("reports a terminal Composio status back to the model as a failure", () => {
    const { layer, scheduled, persisted, captured, activations } = harness({ status: "FAILED" });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(captured).toEqual(["agent_client_tool_resolved", "connection_failed"]);
          expect(resolvedPart(persisted[0])?.output).toMatchObject({ outcome: "failed" });
          expect(resolvedPart(persisted[0])?.output.reason).toContain("failed");
          expect(scheduled).toHaveLength(1);

          expect(activations).toEqual([]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("refuses to answer a prompt it could not resume, leaving it recoverable", () => {
    const { layer, scheduled, persisted } = harness({ modelId: null });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(persisted).toEqual([]);
          expect(scheduled).toEqual([]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("stands down without failing when a generation already holds the conversation", () => {
    const { layer, scheduled, persisted, unlocked } = harness({ lockHeld: true });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(persisted).toEqual([]);
          expect(scheduled).toEqual([]);
          expect(unlocked).toEqual([]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("refuses to touch a message that belongs to another conversation", () => {
    const { layer, scheduled, persisted, unlocked } = harness({
      messageInAnotherConversation: true,
    });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.andThen(
        Effect.sync(() => {
          expect(persisted).toEqual([]);
          expect(scheduled).toEqual([]);
          expect(unlocked).toEqual([CHAT_ID]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect(
    "releases the conversation lock when the resumed generation cannot be scheduled",
    () => {
      const { layer, persisted, unlocked } = harness({ scheduleFails: true });

      return WatchConnection.run(payload, Option.none()).pipe(
        Effect.exit,
        Effect.andThen(
          Effect.sync(() => {
            expect(persisted).toHaveLength(1);
            expect(unlocked).toEqual([CHAT_ID]);
          }),
        ),
        Effect.provide(layer),
      );
    },
  );

  it.effect("keeps polling across the whole budget, then gives up without answering", () => {
    const { layer, scheduled, persisted, pollCount } = harness({ status: "INITIATED" });

    return WatchConnection.run(payload, Option.none()).pipe(
      Effect.fork,
      Effect.tap(() => TestClock.adjust(Duration.minutes(16))),
      Effect.andThen((fiber) => fiber.await),
      Effect.andThen(
        Effect.sync(() => {
          expect(pollCount()).toBeGreaterThan(10);
          expect(persisted).toEqual([]);
          expect(scheduled).toEqual([]);
        }),
      ),
      Effect.provide(layer),
    );
  });
});
