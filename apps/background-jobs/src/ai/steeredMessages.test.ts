import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { claimSteeredInjection } from "./steeredMessages";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const row = (id: string, authorId: string, text: string) => ({
  id,
  authorId,
  eventId: `event-${id}`,
  content: doc(text),
  author: { user: { firstName: "Ada", lastName: "Lovelace" } },
});

const makeLayer = (rows: ReadonlyArray<ReturnType<typeof row>>) => {
  const updateMany = vi.fn(() => Effect.succeed({ count: rows.length }));
  const prisma = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationQueuedMessage: {
      findMany: () => Effect.succeed(rows),
      updateMany,
    },
  } as never);

  return { layer: Layer.mergeAll(prisma, AiObservabilityTestLayer), updateMany };
};

const steerSpans = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents).filter(
    ({ event, properties }) =>
      event === "$ai_span" && properties?.$ai_span_name === "steer_injected",
  );
});

describe("claimSteeredInjection", () => {
  it.effect("records one steer_injected span carrying the claimed counts", () => {
    const { layer, updateMany } = makeLayer([
      row("steer-1", "member-2", "focus on the deploy"),
      row("steer-2", "member-2", "and skip the tests"),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection({
        conversationId: "conversation-1",
        streamId: "stream-1",
        attributeSenders: false,
      }).pipe(provideTestAiTrace());

      expect(injection.messages).toHaveLength(2);
      expect(updateMany).toHaveBeenCalledTimes(1);

      const spans = yield* steerSpans;

      expect(spans).toHaveLength(1);
      expect(spans[0]?.properties?.$ai_trace_id).toBe("trace-test");
      expect(JSON.stringify(spans[0]?.properties)).toContain('"steers":2');
      expect(JSON.stringify(spans[0]?.properties)).toContain('"authors":1');
    }).pipe(Effect.provide(layer));
  });

  it.effect("attributes the last injected sender and ignores an empty final steer", () => {
    const { layer } = makeLayer([
      row("steer-1", "alice", "make the change"),
      row("steer-2", "bob", "commit it"),
      row("steer-3", "carol", ""),
    ]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection({
        conversationId: "conversation-1",
        streamId: "stream-1",
        attributeSenders: false,
      });

      expect(injection.messages).toHaveLength(2);
      expect(injection.attributionMemberId).toBe("bob");
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays silent when nothing was steered", () => {
    const { layer } = makeLayer([]);

    return Effect.gen(function* () {
      const injection = yield* claimSteeredInjection({
        conversationId: "conversation-1",
        streamId: "stream-1",
        attributeSenders: true,
      }).pipe(provideTestAiTrace());

      expect(injection.rows).toHaveLength(0);
      expect(injection.attributionMemberId).toBeUndefined();
      expect(yield* steerSpans).toHaveLength(0);
    }).pipe(Effect.provide(layer));
  });
});
