import type { ModelMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ULID_LENGTH } from "@reintersect/database/ulid";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Effect, Fiber, Layer, Option, Ref, Schema, TestClock } from "effect";
import { vi } from "vitest";
import { type CompactedMessages, makeCompactionState, maybeCompactContext } from "./maybeCompact";

const CONVERSATION_ID = "conversation-1";
const LAST_SORT_PATH = "01J000000000000000000000AA";
const NEXT_SEGMENT_ID = "assistant-b";

class SummarizerUnavailableError extends Schema.TaggedError<SummarizerUnavailableError>()(
  "SummarizerUnavailableError",
  { message: Schema.String },
) {}

const summarizerDown = () =>
  Effect.fail(new SummarizerUnavailableError({ message: "provider down" }));

const bigUserMessage = (): ModelMessage => ({ role: "user", content: "a".repeat(4000) });

const makeLayer = (options?: { readonly lastSortPath?: string }) => {
  const systemEventUpdates = vi.fn();
  const systemEventDeletes = vi.fn();
  const createdEvents: { sortPath: string }[] = [];
  const calls: string[] = [];

  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversation: {
      update: () => Effect.succeed({ id: CONVERSATION_ID }),
      updateMany: () => Effect.succeed({ count: 1 }),
    },
    memberAgentConversationSystemEvent: {
      create: (args: { data: { kind: string; data: unknown } }) =>
        Effect.succeed({ id: "system-1", ...args.data }),
      updateMany: (args: { data: { data: unknown } }) => {
        systemEventUpdates(args.data.data);

        return Effect.succeed({ count: 1 });
      },
      deleteMany: () => {
        systemEventDeletes("system-1");

        return Effect.succeed({ count: 1 });
      },
    },
    memberAgentConversationEvent: {
      findFirst: (args: { where: Record<string, unknown> }) =>
        Effect.succeed(
          "assistantMessageId" in args.where || options?.lastSortPath === undefined
            ? null
            : { sortPath: options.lastSortPath },
        ),
      create: (args: { data: { sortPath: string } }) => {
        calls.push("createEvent");
        createdEvents.push(args.data);

        return Effect.succeed(args.data);
      },
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
  } as never);
  const layer = Layer.mergeAll(prisma, AiObservabilityTestLayer);

  return { layer, systemEventUpdates, systemEventDeletes, createdEvents, calls };
};

const segmentSpy = (calls: string[]) => ({
  beginSegment: Effect.sync(() => {
    calls.push("beginSegment");

    return NEXT_SEGMENT_ID;
  }),
  abandonSegment: Effect.sync(() => {
    calls.push("abandonSegment");
  }),
});

interface RunOverrides {
  readonly contextWindow?: number;
  readonly sensitiveValues?: readonly string[];
  readonly stepNumber?: number;
  readonly assistantMessageId?: string;
  readonly calls?: string[];
  readonly summarize?: (messages: readonly ModelMessage[]) => Effect.Effect<string, Error>;
}

const run = (state: Ref.Ref<Option.Option<CompactedMessages>>, overrides?: RunOverrides) =>
  maybeCompactContext({
    state,
    conversationId: CONVERSATION_ID,
    contextWindow: overrides && "contextWindow" in overrides ? overrides.contextWindow : 100,
    sensitiveValues: overrides?.sensitiveValues ?? [],
    uiMessages: [],
    messages: [bigUserMessage()],
    placement: {
      stepNumber: overrides?.stepNumber ?? 0,
      assistantMessageId: overrides?.assistantMessageId,
      ...segmentSpy(overrides?.calls ?? []),
    },
    summarize: overrides?.summarize ?? (() => Effect.succeed("The summary.")),
  });

describe("maybeCompactContext", () => {
  it.effect("captures a compact_context span on the turn trace when it compacts", () => {
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const state = yield* makeCompactionState;

      const result = yield* run(state).pipe(provideTestAiTrace());

      expect(Option.isSome(result)).toBe(true);

      const spans = (yield* posthog.getCapturedEvents).filter(
        ({ event, properties }) =>
          event === "$ai_span" && properties?.$ai_span_name === "compact_context",
      );

      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties?.$ai_trace_id).toBe("trace-test");
      expect(JSON.stringify(spans[0]?.properties)).toContain('"compacted":true');
      expect(JSON.stringify(spans[0]?.properties)).toContain('"tokens_before"');
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays quiet below the threshold", () => {
    const { layer } = makeLayer();
    const summarize = vi.fn(() => Effect.succeed("unused"));

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, { contextWindow: 1_000_000, summarize });

      expect(Option.isNone(result)).toBe(true);
      expect(summarize).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips models without a known context window", () => {
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, { contextWindow: undefined });

      expect(Option.isNone(result)).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("compacts once, then replays the stored replacement only at step zero", () => {
    const { layer, systemEventUpdates } = makeLayer();
    const summarize = vi.fn(() => Effect.succeed("The summary."));

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const first = yield* run(state, { summarize });
      const midRun = yield* run(state, { summarize, stepNumber: 3 });
      const retried = yield* run(state, { summarize, stepNumber: 0 });

      expect(Option.isSome(first)).toBe(true);
      expect(Option.getOrThrow(first)).toHaveLength(1);
      expect(JSON.stringify(Option.getOrThrow(first)[0])).toContain("The summary.");
      expect(Option.isNone(midRun)).toBe(true);
      expect(retried).toStrictEqual(first);
      expect(summarize).toHaveBeenCalledTimes(1);
      expect(systemEventUpdates).toHaveBeenCalledWith(
        expect.objectContaining({ status: "done", summary: "The summary." }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("splits the assistant message and appends the checkpoint after it mid-run", () => {
    const { layer, calls, createdEvents } = makeLayer({ lastSortPath: LAST_SORT_PATH });

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, {
        stepNumber: 3,
        assistantMessageId: "assistant-a",
        calls,
      });

      expect(Option.isSome(result)).toBe(true);
      expect(calls).toStrictEqual(["beginSegment", "createEvent"]);
      expect(createdEvents[0]?.sortPath).toHaveLength(ULID_LENGTH);
      expect((createdEvents[0]?.sortPath ?? "") > LAST_SORT_PATH).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves the assistant message whole when it compacts at step zero", () => {
    const { layer, calls } = makeLayer({ lastSortPath: LAST_SORT_PATH });

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, { assistantMessageId: "assistant-a", calls });

      expect(Option.isSome(result)).toBe(true);
      expect(calls).toStrictEqual(["createEvent"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("disarms the segment boundary when a mid-run summarizer fails", () => {
    const { layer, calls } = makeLayer({ lastSortPath: LAST_SORT_PATH });

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, {
        stepNumber: 3,
        calls,
        summarize: summarizerDown,
      });

      expect(Option.isNone(result)).toBe(true);
      expect(calls).toStrictEqual(["beginSegment", "createEvent", "abandonSegment"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("redacts sensitive values before persisting or reusing the summary", () => {
    const { layer, systemEventUpdates } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state, {
        sensitiveValues: ["hunter2-secret"],
        summarize: () => Effect.succeed("The API key is hunter2-secret."),
      });

      const replacement = JSON.stringify(Option.getOrThrow(result));
      expect(replacement).not.toContain("hunter2-secret");
      expect(replacement).toContain("[Redacted]");
      expect(systemEventUpdates).toHaveBeenCalledWith(
        expect.objectContaining({ summary: "The API key is [Redacted]." }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "abandons the pending event and continues uncompacted when the summarizer fails",
    () => {
      const { layer, systemEventUpdates, systemEventDeletes } = makeLayer();

      return Effect.gen(function* () {
        const state = yield* makeCompactionState;

        const result = yield* run(state, {
          summarize: summarizerDown,
        });

        expect(Option.isNone(result)).toBe(true);
        expect(Option.isNone(yield* Ref.get(state))).toBe(true);
        expect(systemEventDeletes).toHaveBeenCalledTimes(1);
        expect(systemEventUpdates).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("times out a hung summarizer and abandons the pending event", () => {
    const { layer, systemEventDeletes } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const fiber = yield* Effect.fork(run(state, { summarize: () => Effect.never }));

      yield* TestClock.adjust("3 minutes");
      const result = yield* Fiber.join(fiber);

      expect(Option.isNone(result)).toBe(true);
      expect(systemEventDeletes).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the in-run summary when completing the event fails", () => {
    const systemEventDeletes = vi.fn();
    const failingComplete = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        $transaction: (effect: Effect.Effect<unknown>) => effect,
        memberAgentConversation: {
          update: () => Effect.succeed({ id: CONVERSATION_ID }),
          updateMany: () => Effect.succeed({ count: 1 }),
        },
        memberAgentConversationSystemEvent: {
          create: (args: { data: { kind: string; data: unknown } }) =>
            Effect.succeed({ id: "system-1", ...args.data }),
          updateMany: () => Effect.die(new Error("database gone")),
          deleteMany: () => {
            systemEventDeletes("system-1");

            return Effect.succeed({ count: 1 });
          },
        },
        memberAgentConversationEvent: {
          findFirst: () => Effect.succeed(null),
          create: (args: { data: unknown }) => Effect.succeed(args.data),
          deleteMany: () => Effect.succeed({ count: 1 }),
        },
      } as never),
      AiObservabilityTestLayer,
    );

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state);

      expect(Option.isSome(result)).toBe(true);
      expect(Option.isSome(yield* Ref.get(state))).toBe(true);
      expect(systemEventDeletes).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(failingComplete));
  });
});
