import type { ModelMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ULID_LENGTH } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Duration, Effect, Fiber, Layer, Option, Ref, Schema, TestClock } from "effect";
import { vi } from "vitest";
import {
  type CompactedMessages,
  type CompactionRunState,
  makeCompactionState,
  maybeCompactContext,
} from "./maybeCompact";
import { COMPACTION_HEARTBEAT_INTERVAL } from "./persistEvent";

const CONVERSATION_ID = "conversation-1";
const LAST_SORT_PATH = "01J000000000000000000000AA";
const NEXT_SEGMENT_ID = "assistant-b";
const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

class SummarizerUnavailableError extends Schema.TaggedError<SummarizerUnavailableError>()(
  "SummarizerUnavailableError",
  { message: Schema.String },
) {}

const summarizerDown = () =>
  Effect.fail(new SummarizerUnavailableError({ message: "provider down" }));

const bigUserMessage = (): ModelMessage => ({ role: "user", content: "a".repeat(4000) });

const smallUserMessage: ModelMessage = { role: "user", content: "ok" };

const retainedEvent = (text: string) => ({
  id: "event-1",
  sortPath: "event-1",
  userMessageId: "user-message-1",
  userMessage: {
    id: "user-message-1",
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
    author: { user: { firstName: "Ada", lastName: "Lovelace" } },
    attachments: [],
  },
});

const telemetry = AnalyticsService.Default.pipe(Layer.provideMerge(AiObservabilityTestLayer));

interface SystemEventUpdateArgs {
  readonly data: { readonly data?: unknown; readonly updatedAt?: Date };
}

const makeLayer = (options?: {
  readonly lastSortPath?: string;
  readonly retained?: readonly unknown[];
  readonly runningTasks?: readonly unknown[];
}) => {
  const systemEventUpdates = vi.fn();
  const systemEventDeletes = vi.fn();
  const heartbeats: number[] = [];
  const createdEvents: { sortPath: string }[] = [];
  const calls: string[] = [];

  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationTask: {
      findMany: () => Effect.succeed(options?.runningTasks ?? []),
    },
    memberAgentConversation: {
      update: () => Effect.succeed({ id: CONVERSATION_ID }),
      updateMany: () => Effect.succeed({ count: 1 }),
    },
    memberAgentConversationSystemEvent: {
      create: (args: { data: { kind: string; data: unknown } }) =>
        Effect.succeed({ id: "system-1", ...args.data }),
      updateMany: ({ data }: SystemEventUpdateArgs) => {
        if (data.updatedAt === undefined) systemEventUpdates(data.data);
        else heartbeats.push(data.updatedAt.getTime());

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
      findMany: () => Effect.succeed(options?.retained ?? [retainedEvent("Sort my inbox, please")]),
      create: (args: { data: { sortPath: string } }) => {
        calls.push("createEvent");
        createdEvents.push(args.data);

        return Effect.succeed(args.data);
      },
      deleteMany: () => Effect.succeed({ count: 1 }),
    },
  } as never);
  const layer = Layer.mergeAll(prisma, telemetry);

  return { layer, systemEventUpdates, systemEventDeletes, heartbeats, createdEvents, calls };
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
  readonly messages?: readonly ModelMessage[];
  readonly summarize?: (messages: readonly ModelMessage[]) => Effect.Effect<string, Error>;
}

const run = (state: Ref.Ref<CompactionRunState>, overrides?: RunOverrides) =>
  maybeCompactContext({
    state,
    conversationId: CONVERSATION_ID,
    contextWindow: overrides && "contextWindow" in overrides ? overrides.contextWindow : 100,
    sensitiveValues: overrides?.sensitiveValues ?? [],
    attributeSenders: false,
    codingEnabled: false,
    user: USER,
    uiMessages: [],
    messages: overrides?.messages ?? [bigUserMessage()],
    placement: {
      stepNumber: overrides?.stepNumber ?? 0,
      assistantMessageId: overrides?.assistantMessageId,
      ...segmentSpy(overrides?.calls ?? []),
    },
    summarize: overrides?.summarize ?? (() => Effect.succeed("The summary.")),
  });

const compactionEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents).filter(
    ({ event }) => event === "agent_conversation_compacted",
  );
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
      expect(JSON.stringify(spans[0]?.properties)).toContain('"retained_messages":1');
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

  it.effect("never compacts while a tool call is still unanswered", () => {
    const { layer } = makeLayer();
    const summarize = vi.fn(() => Effect.succeed("unused"));

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;
      const result = yield* run(state, {
        summarize,
        messages: [
          bigUserMessage(),
          {
            role: "assistant",
            content: [{ type: "tool-call", toolCallId: "pending", toolName: "Search", input: {} }],
          },
        ],
      });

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

  it.effect("compacts again later in the turn once the context crosses the threshold again", () => {
    const { layer, calls } = makeLayer();
    const summarize = vi
      .fn<(messages: readonly ModelMessage[]) => Effect.Effect<string, Error>>()
      .mockReturnValueOnce(Effect.succeed("The first summary."))
      .mockReturnValueOnce(Effect.succeed("The second summary."));

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const first = yield* run(state, { summarize });
      const below = yield* run(state, { summarize, stepNumber: 1, messages: [smallUserMessage] });
      const second = yield* run(state, { summarize, stepNumber: 4, calls });
      const stillOver = yield* run(state, { summarize, stepNumber: 5 });

      expect(Option.isSome(first)).toBe(true);
      expect(Option.isNone(below)).toBe(true);
      expect(JSON.stringify(Option.getOrThrow(second)[0])).toContain("The second summary.");
      expect(Option.isNone(stillOver)).toBe(true);
      expect(summarize).toHaveBeenCalledTimes(2);
      expect(calls).toStrictEqual(["createEvent", "beginSegment", "createEvent"]);
      expect(yield* Ref.get(state)).toStrictEqual({
        _tag: "compacted",
        replacement: Option.getOrThrow(second),
        rearmed: false,
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("never splits an open tool call when it compacts again", () => {
    const { layer } = makeLayer();
    const summarize = vi.fn(() => Effect.succeed("The summary."));

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      yield* run(state, { summarize });
      yield* run(state, { summarize, stepNumber: 1, messages: [smallUserMessage] });
      const result = yield* run(state, {
        summarize,
        stepNumber: 2,
        messages: [
          bigUserMessage(),
          {
            role: "assistant",
            content: [{ type: "tool-call", toolCallId: "pending", toolName: "Search", input: {} }],
          },
        ],
      });

      expect(Option.isNone(result)).toBe(true);
      expect(summarize).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("stops compacting for the run once a later compaction fails", () => {
    const { layer } = makeLayer();
    const summarize = vi
      .fn<(messages: readonly ModelMessage[]) => Effect.Effect<string, Error>>()
      .mockReturnValueOnce(Effect.succeed("The summary."))
      .mockImplementation(summarizerDown);

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      yield* run(state, { summarize });
      yield* run(state, { summarize, stepNumber: 1, messages: [smallUserMessage] });
      const failed = yield* run(state, { summarize, stepNumber: 2 });
      const afterwards = yield* run(state, { summarize, stepNumber: 3 });

      expect(Option.isNone(failed)).toBe(true);
      expect(Option.isNone(afterwards)).toBe(true);
      expect(summarize).toHaveBeenCalledTimes(2);
      expect((yield* Ref.get(state))._tag).toBe("failed");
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

  it.effect("keeps the earlier user messages verbatim in the replacement", () => {
    const { layer } = makeLayer({ retained: [retainedEvent("Sort my inbox, please")] });

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state);

      const replacement = JSON.stringify(Option.getOrThrow(result));
      expect(replacement).toContain("The summary.");
      expect(replacement).toContain("Sort my inbox, please");
      expect(replacement).toContain('<user_message index=\\"1\\">');
    }).pipe(Effect.provide(layer));
  });

  it.effect("names the tasks still running when the summary was written", () => {
    const { layer } = makeLayer({
      runningTasks: [
        {
          id: "task-1",
          kind: "RepositorySetup",
          description: "Set up acme/widget",
          state: "Running",
          summary: null,
          commandId: null,
          repository: { githubRepositoryId: "repository-1" },
          startedAt: new Date("2026-09-21T10:14:03.000Z"),
          finishedAt: null,
        },
      ],
    });

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state);

      const replacement = JSON.stringify(Option.getOrThrow(result));
      expect(replacement).toContain("## Running tasks");
      expect(replacement).toContain("task-1 · repository setup · Set up acme/widget");
    }).pipe(Effect.provide(layer));
  });

  it.effect("compacts with an empty retained list when the history read fails", () => {
    const systemEventUpdates = vi.fn();
    const failingRetained = Layer.mergeAll(
      Layer.succeed(PrismaService, {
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
          deleteMany: () => Effect.succeed({ count: 1 }),
        },
        memberAgentConversationEvent: {
          findFirst: () => Effect.succeed(null),
          findMany: () => Effect.die(new Error("database gone")),
          create: (args: { data: unknown }) => Effect.succeed(args.data),
          deleteMany: () => Effect.succeed({ count: 1 }),
        },
      } as never),
      telemetry,
    );

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state);

      expect(Option.isSome(result)).toBe(true);
      expect(JSON.stringify(Option.getOrThrow(result))).toContain("The summary.");
      expect(JSON.stringify(Option.getOrThrow(result))).not.toContain("user_message");
      expect(systemEventUpdates).toHaveBeenCalledWith(
        expect.objectContaining({ status: "done", summary: "The summary." }),
      );
    }).pipe(Effect.provide(failingRetained));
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

  it.effect("redacts sensitive values in the summary and the retained messages", () => {
    const { layer, systemEventUpdates } = makeLayer({
      retained: [retainedEvent("The key is hunter2-secret")],
    });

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

        const result = yield* run(state, { summarize: summarizerDown });

        expect(Option.isNone(result)).toBe(true);
        expect((yield* Ref.get(state))._tag).toBe("failed");
        expect(systemEventDeletes).toHaveBeenCalledTimes(1);
        expect(systemEventUpdates).not.toHaveBeenCalled();
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("never retries the summarizer after a failure in the same run", () => {
    const { layer } = makeLayer();
    const summarize = vi.fn(summarizerDown);

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const first = yield* run(state, { summarize });
      const second = yield* run(state, { summarize });

      expect(Option.isNone(first)).toBe(true);
      expect(Option.isNone(second)).toBe(true);
      expect(summarize).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("settles an interrupted attempt so the run never summarizes twice", () => {
    const { layer, systemEventDeletes } = makeLayer();
    const summarize = vi.fn(() => Effect.never);

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const fiber = yield* Effect.fork(run(state, { summarize }));

      yield* TestClock.adjust("1 second");
      yield* Fiber.interrupt(fiber);

      const second = yield* run(state, { summarize });
      const captured = yield* compactionEvents;

      expect((yield* Ref.get(state))._tag).toBe("failed");
      expect(Option.isNone(second)).toBe(true);
      expect(summarize).toHaveBeenCalledTimes(1);
      expect(systemEventDeletes).toHaveBeenCalledTimes(1);
      expect(captured).toHaveLength(1);
      expect(captured[0]?.properties).toMatchObject({
        outcome: "abandoned",
        reason: "interrupted",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps a slow summarizer running without a time limit", () => {
    const { layer, systemEventDeletes } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const fiber = yield* Effect.fork(run(state, { summarize: () => Effect.never }));

      yield* TestClock.adjust("2 hours");

      expect(systemEventDeletes).not.toHaveBeenCalled();

      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "keeps the pending event alive while a long summary runs and stops once it lands",
    () => {
      const { layer, heartbeats, systemEventUpdates } = makeLayer();
      const intervalMs = Duration.toMillis(COMPACTION_HEARTBEAT_INTERVAL);
      const summarize = () =>
        Effect.as(Effect.sleep(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 2.5)), "The summary.");

      return Effect.gen(function* () {
        const state = yield* makeCompactionState;

        const fiber = yield* Effect.fork(run(state, { summarize }));

        yield* TestClock.adjust(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 2.5));
        const result = yield* Fiber.join(fiber);
        yield* TestClock.adjust(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 5));

        expect(Option.isSome(result)).toBe(true);
        expect(heartbeats).toStrictEqual([0, intervalMs, 2 * intervalMs]);
        expect(systemEventUpdates).toHaveBeenCalledWith(
          expect.objectContaining({ status: "done", summary: "The summary." }),
        );
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("stops the heartbeat once a long summary fails and the event is abandoned", () => {
    const { layer, heartbeats, systemEventDeletes } = makeLayer();
    const summarize = () =>
      Effect.zipRight(
        Effect.sleep(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 1.5)),
        summarizerDown(),
      );

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const fiber = yield* Effect.fork(run(state, { summarize }));

      yield* TestClock.adjust(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 1.5));
      const result = yield* Fiber.join(fiber);
      yield* TestClock.adjust(Duration.times(COMPACTION_HEARTBEAT_INTERVAL, 5));

      expect(Option.isNone(result)).toBe(true);
      expect(heartbeats).toStrictEqual([0, Duration.toMillis(COMPACTION_HEARTBEAT_INTERVAL)]);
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
          findMany: () => Effect.succeed([]),
          create: (args: { data: unknown }) => Effect.succeed(args.data),
          deleteMany: () => Effect.succeed({ count: 1 }),
        },
      } as never),
      telemetry,
    );

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      const result = yield* run(state);
      const captured = yield* compactionEvents;

      expect(Option.isSome(result)).toBe(true);
      expect((yield* Ref.get(state))._tag).toBe("compacted");
      expect(systemEventDeletes).toHaveBeenCalledTimes(1);
      expect(captured).toHaveLength(1);
      expect(captured[0]?.properties).toMatchObject({
        outcome: "abandoned",
        reason: "checkpoint_lost",
      });
    }).pipe(Effect.provide(failingComplete));
  });

  it.effect("captures the compacted outcome once the checkpoint is stored", () => {
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      yield* run(state);
      const captured = yield* compactionEvents;

      expect(captured).toHaveLength(1);
      expect(captured[0]?.distinctId).toBe(USER.userId);
      expect(captured[0]?.properties).toMatchObject({
        conversation_id: CONVERSATION_ID,
        agent_kind: "reintersect",
        system_event_id: "system-1",
        outcome: "compacted",
        trigger: "automatic",
        $insert_id: "agent-compaction-system-1",
      });
      expect(typeof captured[0]?.properties?.tokens_before).toBe("number");
    }).pipe(Effect.provide(layer));
  });

  it.effect("captures the abandoned outcome when the summarizer fails", () => {
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* makeCompactionState;

      yield* run(state, { summarize: summarizerDown });
      const captured = yield* compactionEvents;

      expect(captured).toHaveLength(1);
      expect(captured[0]?.properties).toMatchObject({
        conversation_id: CONVERSATION_ID,
        outcome: "abandoned",
        reason: "summarizer_failed",
        trigger: "automatic",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("compacts even when the analytics capture fails", () => {
    const { layer, systemEventUpdates } = makeLayer();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const state = yield* makeCompactionState;

      yield* posthog.failCaptures;
      const result = yield* run(state);

      expect(Option.isSome(result)).toBe(true);
      expect(systemEventUpdates).toHaveBeenCalledWith(
        expect.objectContaining({ status: "done", summary: "The summary." }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("returns the replacement without a state of its own for an untried run", () => {
    const { layer } = makeLayer();

    return Effect.gen(function* () {
      const state = yield* Ref.make<CompactionRunState>({ _tag: "untried" });

      const result = yield* run(state);
      const stored = yield* Ref.get(state);

      expect(stored._tag).toBe("compacted");
      expect(stored._tag === "compacted" ? stored.replacement : []).toStrictEqual(
        Option.getOrElse(result, () => [] as CompactedMessages),
      );
    }).pipe(Effect.provide(layer));
  });
});
