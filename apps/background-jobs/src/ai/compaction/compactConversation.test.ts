import type { ModelMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { AnalyticsService } from "@reintersect/effect/services";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Fiber, Layer, Schema, TestClock } from "effect";
import { vi } from "vitest";
import { compactConversation } from "./compactConversation";

const CHAT_ID = "conversation-1";
const SYSTEM_EVENT_ID = "compaction-1";
const STARTED_AT = new Date(1_700_000_000_000);

class SummarizerUnavailableError extends Schema.TaggedError<SummarizerUnavailableError>()(
  "SummarizerUnavailableError",
  { message: Schema.String },
) {}

const user = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const userEvent = {
  id: "event-0",
  sortPath: "event-0",
  userMessageId: "user-1",
  userMessage: {
    id: "user-1",
    author: { user: { firstName: "Ada", lastName: "Lovelace" } },
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Sort my inbox" }] }],
    },
  },
  assistantMessageId: null,
  assistantMessage: null,
  systemEventId: null,
  systemEvent: null,
};

const settledAssistant = {
  id: "assistant-1",
  role: "assistant",
  parts: [{ type: "text", text: "Sorted." }],
  metadata: { timing: { startedAt: 1, finishedAt: 2, steps: [] } },
} as unknown as AgentUIMessage;

const pendingQuestion = {
  id: "assistant-1",
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice",
      toolCallId: "ask-1",
      state: "input-available",
      input: { questions: [{ title: "Which inbox?", replies: [{ reply: "Work" }] }] },
    },
  ],
} as unknown as AgentUIMessage;

const assistantEvent = (message: AgentUIMessage) => {
  const { segments, items, details } = transcriptRows({
    conversationId: CHAT_ID,
    parentEvent: { id: "event-1", sortPath: "event-1" },
    message,
    settled: true,
  });

  return {
    id: "event-1",
    sortPath: "event-1",
    userMessageId: null,
    userMessage: null,
    assistantMessageId: message.id,
    assistantMessage: {
      id: message.id,
      message: { ...message, parts: [] },
      segments,
      items: items.map((item) => ({
        ...item,
        detail: details.find(({ itemId }) => itemId === item.id) ?? null,
      })),
    },
    systemEventId: null,
    systemEvent: null,
  };
};

interface FixtureOptions {
  readonly status?: "pending" | "done";
  readonly events?: readonly unknown[];
}

const makeFixture = ({ status = "pending", events = [userEvent] }: FixtureOptions = {}) => {
  const completions = vi.fn();
  const abandons = vi.fn();
  const windowReads = vi.fn();

  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversation: {
      findUnique: () =>
        Effect.succeed({
          id: CHAT_ID,
          memberId: user.memberId,
          organizationId: user.orgId,
          hasMultipleParticipants: false,
        }),
      updateMany: () => Effect.succeed({ count: 1 }),
    },
    memberAgentConversationSystemEvent: {
      findUnique: () =>
        Effect.succeed({
          id: SYSTEM_EVENT_ID,
          data: status === "pending" ? { status } : { status, summary: "old", durationMs: 1 },
          createdAt: STARTED_AT,
          event: { sortPath: "event-9" },
        }),
      findMany: () => Effect.succeed([]),
      updateMany: (args: { data: { data: unknown } }) => {
        completions(args.data.data);

        return Effect.succeed({ count: 1 });
      },
      deleteMany: () => {
        abandons(SYSTEM_EVENT_ID);

        return Effect.succeed({ count: 1 });
      },
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed(null),
      findMany: (args: { where: unknown }) => {
        windowReads(args.where);

        return Effect.succeed(events);
      },
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
  } as never);

  const layer = AnalyticsService.Default.pipe(
    Layer.provideMerge(Layer.mergeAll(prisma, AiObservabilityTestLayer)),
  );

  return { layer, completions, abandons, windowReads };
};

interface RunOverrides {
  readonly sensitiveValues?: readonly string[];
  readonly summarize?: (
    messages: readonly ModelMessage[],
  ) => Effect.Effect<string, SummarizerUnavailableError>;
}

const run = (overrides: RunOverrides = {}) =>
  compactConversation({
    chatId: CHAT_ID,
    systemEventId: SYSTEM_EVENT_ID,
    user,
    modelProvider: "AnthropicClaudeCode",
    modelId: "claude-haiku-4-5",
    traceEnabled: true,
    sensitiveValues: overrides.sensitiveValues ?? [],
    summarize: overrides.summarize ?? (() => Effect.succeed("The summary.")),
  }).pipe(Effect.scoped);

describe("compactConversation", () => {
  it.effect("completes the pending event with a redacted summary and a token estimate", () => {
    const { layer, completions, abandons } = makeFixture({
      events: [userEvent, assistantEvent(settledAssistant)],
    });

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const result = yield* run({
        sensitiveValues: ["hunter2-secret"],
        summarize: () => Effect.succeed("The token was hunter2-secret."),
      });

      expect(result.outcome).toBe("compacted");
      expect(typeof result.tokensBefore).toBe("number");
      expect(abandons).not.toHaveBeenCalled();
      expect(completions).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "done",
          summary: "The token was [Redacted].",
          tokensBefore: expect.any(Number),
        }),
      );

      const events = yield* posthog.getCapturedEvents;
      const trace = events.find(({ event }) => event === "$ai_trace");
      const span = events.find(
        ({ event, properties }) =>
          event === "$ai_span" && properties?.$ai_span_name === "compact_context",
      );

      expect(trace?.properties?.$ai_trace_id).toBe(SYSTEM_EVENT_ID);
      expect(trace?.properties?.$ai_session_id).toBe(CHAT_ID);
      expect(JSON.stringify(trace?.properties)).toContain('"compaction_trigger":"manual"');
      expect(span?.properties?.$ai_trace_id).toBe(SYSTEM_EVENT_ID);
      expect(JSON.stringify(span?.properties)).toContain('"compacted":true');
    }).pipe(Effect.provide(layer));
  });

  it.effect("reads only top-level events before the pending checkpoint", () => {
    const { layer, windowReads } = makeFixture({
      events: [userEvent, assistantEvent(settledAssistant)],
    });

    return Effect.gen(function* () {
      yield* run();

      expect(windowReads).toHaveBeenCalledWith({
        conversationId: CHAT_ID,
        parentId: null,
        sortPath: { lt: "event-9" },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves an already settled event alone", () => {
    const { layer, completions, abandons } = makeFixture({ status: "done" });
    const summarize = vi.fn(() => Effect.succeed("unused"));

    return Effect.gen(function* () {
      const result = yield* run({ summarize });

      expect(result).toStrictEqual({ outcome: "already-settled" });
      expect(summarize).not.toHaveBeenCalled();
      expect(completions).not.toHaveBeenCalled();
      expect(abandons).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("abandons when nothing new exists since the last checkpoint", () => {
    const { layer, completions, abandons } = makeFixture({ events: [] });
    const summarize = vi.fn(() => Effect.succeed("unused"));

    return Effect.gen(function* () {
      const result = yield* run({ summarize });

      expect(result).toStrictEqual({
        outcome: "abandoned",
        reason: "nothing_to_compact",
        tokensBefore: undefined,
      });
      expect(summarize).not.toHaveBeenCalled();
      expect(completions).not.toHaveBeenCalled();
      expect(abandons).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("abandons instead of summarizing over an unanswered client tool", () => {
    const { layer, abandons } = makeFixture({
      events: [userEvent, assistantEvent(pendingQuestion)],
    });
    const summarize = vi.fn(() => Effect.succeed("unused"));

    return Effect.gen(function* () {
      const result = yield* run({ summarize });

      expect(result).toStrictEqual({
        outcome: "abandoned",
        reason: "unanswered_tool_call",
        tokensBefore: undefined,
      });
      expect(summarize).not.toHaveBeenCalled();
      expect(abandons).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("abandons the pending event when the summarizer fails", () => {
    const { layer, completions, abandons } = makeFixture();

    return Effect.gen(function* () {
      const result = yield* run({
        summarize: () => Effect.fail(new SummarizerUnavailableError({ message: "provider down" })),
      });

      expect(result.outcome).toBe("abandoned");
      expect(result.reason).toBe("summarizer_failed");
      expect(typeof result.tokensBefore).toBe("number");
      expect(completions).not.toHaveBeenCalled();
      expect(abandons).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("times out a hung summarizer after fifteen minutes and abandons the event", () => {
    const { layer, abandons } = makeFixture();

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(run({ summarize: () => Effect.never }));

      yield* TestClock.adjust("16 minutes");
      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("abandoned");
      expect(result.reason).toBe("timed_out");
      expect(abandons).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });
});
