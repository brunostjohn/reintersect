import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Deferred, Effect, Layer, Logger, LogLevel, Schema, TestClock } from "effect";
import { makeAssistantCheckpoints } from "./checkpointAssistantResponse";

class DatabaseUnavailableError extends Schema.TaggedError<DatabaseUnavailableError>()(
  "DatabaseUnavailableError",
  {},
) {}

const CHAT_ID = "conversation-1";
const STREAM_ID = "stream-1";

const streamingMessage = (id: string) =>
  ({
    id,
    role: "assistant",
    parts: [
      { type: "step-start", startedAt: 0 },
      { type: "text", text: "Working on it", state: "streaming" },
    ],
    metadata: { timing: { startedAt: 0, steps: [] } },
  }) as unknown as AgentUIMessage;

interface CheckpointFixtureOptions {
  readonly fail?: boolean;
  readonly gate?: Deferred.Deferred<void>;
}

const checkpointFixture = (options: CheckpointFixtureOptions = {}) => {
  const updates: Array<{ where: unknown; data: { message: AgentUIMessage } }> = [];
  const warnings: Array<unknown> = [];
  const prisma = Layer.succeed(PrismaService, {
    memberAgentConversationAssistantMessage: {
      update: (request: { where: unknown; data: { message: AgentUIMessage } }) =>
        options.fail
          ? Effect.fail(new DatabaseUnavailableError())
          : Effect.sync(() => {
              updates.push(request);

              return { id: "assistant-1" };
            }).pipe(Effect.zipLeft(options.gate ? Deferred.await(options.gate) : Effect.void)),
    },
  } as unknown as PrismaService);
  const logger = Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      if (LogLevel.greaterThanEqual(logLevel, LogLevel.Warning)) warnings.push(message);
    }),
  );

  return { updates, warnings, layer: Layer.merge(prisma, logger) };
};

const settle = (flush: Effect.Effect<void>) =>
  Effect.yieldNow().pipe(Effect.repeatN(5), Effect.zipRight(flush));

describe("makeAssistantCheckpoints", () => {
  it.effect("writes the first step with settled parts and the trace id", () => {
    const fixture = checkpointFixture();

    return Effect.gen(function* () {
      const checkpoints = yield* makeAssistantCheckpoints({ chatId: CHAT_ID, streamId: STREAM_ID });

      yield* checkpoints.onStep(streamingMessage("assistant-1"));
      yield* settle(checkpoints.flush);

      expect(fixture.updates).toHaveLength(1);
      expect(fixture.updates[0]?.where).toStrictEqual({
        id: "assistant-1",
        conversationId: CHAT_ID,
      });

      const written = fixture.updates[0]?.data.message;

      expect(written?.parts[1]).toMatchObject({ type: "text", state: "done" });
      expect(written?.metadata).toMatchObject({ traceId: STREAM_ID });
      expect(written?.metadata?.timing).toStrictEqual({ startedAt: 0, steps: [] });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("skips steps inside the interval and writes again after it", () => {
    const fixture = checkpointFixture();

    return Effect.gen(function* () {
      const checkpoints = yield* makeAssistantCheckpoints({ chatId: CHAT_ID, streamId: STREAM_ID });

      yield* checkpoints.onStep(streamingMessage("assistant-1"));
      yield* settle(checkpoints.flush);
      yield* TestClock.adjust("14 seconds");
      yield* checkpoints.onStep(streamingMessage("assistant-1"));
      yield* settle(checkpoints.flush);

      expect(fixture.updates).toHaveLength(1);

      yield* TestClock.adjust("1 second");
      yield* checkpoints.onStep(streamingMessage("assistant-2"));
      yield* settle(checkpoints.flush);

      expect(fixture.updates).toHaveLength(2);
      expect(fixture.updates[1]?.where).toStrictEqual({
        id: "assistant-2",
        conversationId: CHAT_ID,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("swallows and logs a failed write", () => {
    const fixture = checkpointFixture({ fail: true });

    return Effect.gen(function* () {
      const checkpoints = yield* makeAssistantCheckpoints({ chatId: CHAT_ID, streamId: STREAM_ID });

      const result = yield* checkpoints.onStep(streamingMessage("assistant-1")).pipe(Effect.exit);
      yield* settle(checkpoints.flush);

      expect(result._tag).toBe("Success");
      expect(fixture.updates).toHaveLength(0);
      expect(fixture.warnings).toStrictEqual([["Assistant checkpoint write failed"]]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("skips a step while the previous write is still in flight", () =>
    Effect.gen(function* () {
      const gate = yield* Deferred.make<void>();
      const fixture = checkpointFixture({ gate });

      yield* Effect.gen(function* () {
        const checkpoints = yield* makeAssistantCheckpoints({
          chatId: CHAT_ID,
          streamId: STREAM_ID,
        });

        yield* checkpoints.onStep(streamingMessage("assistant-1"));
        yield* Effect.yieldNow().pipe(Effect.repeatN(5));
        yield* TestClock.adjust("20 seconds");
        yield* checkpoints.onStep(streamingMessage("assistant-1"));
        yield* Effect.yieldNow().pipe(Effect.repeatN(5));
        yield* Deferred.succeed(gate, undefined);
        yield* settle(checkpoints.flush);

        expect(fixture.updates).toHaveLength(1);
      }).pipe(Effect.provide(fixture.layer));
    }),
  );
});
