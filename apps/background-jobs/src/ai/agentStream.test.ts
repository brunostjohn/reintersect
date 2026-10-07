import type { FinishReason, InferUIMessageChunk, UIMessageStreamWriter } from "ai";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import { it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "@reintersect/effect/errors";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { APICallError, RetryError } from "ai";
import {
  Duration,
  Effect,
  Exit,
  Fiber,
  Logger,
  Option,
  Ref,
  Scope,
  Stream,
  TestClock,
} from "effect";
import { expect } from "vitest";
import { AGENT_STREAM_MAX_RETRIES, failOnProviderErrorParts, runAgentStream } from "./agentStream";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

const RETRY_WINDOW = Duration.minutes(1);

const TURN = {
  agent: "reintersect",
  conversationId: "conversation-1",
  streamId: "stream-1",
} as const;

const providerFailure = (status: number, headers?: Record<string, string>) =>
  new AiGenerationError({
    cause: new AiMessageStreamOpaqueCause({
      message: "stream failed",
      originalError: Option.some(
        new APICallError({
          message: "call failed",
          url: "https://api.anthropic.com/v1/messages",
          requestBodyValues: {},
          statusCode: status,
          responseHeaders: headers,
        }),
      ),
    }),
  });

const textChunk = (id: string): Chunk => ({ type: "text-delta", id, delta: "hi" }) as Chunk;

const collectingWriter = (writes: Chunk[]) =>
  ({
    write: (chunk: Chunk) => {
      writes.push(chunk);
    },
    merge: () => {},
    onError: undefined,
  }) as unknown as UIMessageStreamWriter<AgentUIMessage>;

const errorParts = (writes: Chunk[]) =>
  writes
    .filter((chunk): chunk is Chunk & { data: AgentErrorData } => chunk.type === "data-agentError")
    .map((chunk) => chunk.data);

interface ScenarioOptions {
  readonly failures: readonly AiGenerationError[];
  readonly chunksBeforeFailure?: number;
  readonly succeedAfterFailures?: boolean;
  readonly retryLimit?: number;
}

const scenario = ({
  failures,
  chunksBeforeFailure = 0,
  succeedAfterFailures = true,
  retryLimit,
}: ScenarioOptions) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;
    const writes: Chunk[] = [];
    const calls = yield* Ref.make(0);
    const writer = collectingWriter(writes);

    const openStream = () =>
      Effect.gen(function* () {
        const call = yield* Ref.updateAndGet(calls, (count) => count + 1);
        const failure = failures[call - 1];

        if (failure === undefined) {
          return succeedAfterFailures
            ? Stream.make(textChunk("ok"))
            : Stream.fail(providerFailure(500));
        }

        const emitted = Stream.fromIterable(
          Array.from({ length: chunksBeforeFailure }, (_, index) => textChunk(`partial-${index}`)),
        );

        return Stream.concat(emitted, Stream.fail(failure));
      });

    const fiber = yield* Effect.fork(
      runAgentStream({
        ...TURN,
        writer,
        provider: ModelProvider.AnthropicClaudeCode,
        retryLimit,
        openStream,
      }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    const end = yield* Fiber.join(fiber);

    const attemptSpans = (yield* posthog.getCapturedEvents).filter(
      (event) => event.properties?.$ai_span_name === "agent_attempt",
    );

    return {
      writes,
      end,
      errors: errorParts(writes),
      attempts: yield* Ref.get(calls),
      attemptSpans,
    };
  }).pipe(Effect.scoped, provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer));

it.effect("writes chunks straight through when nothing goes wrong", () =>
  Effect.gen(function* () {
    const { writes, errors, end } = yield* scenario({ failures: [] });

    expect(writes).toHaveLength(1);
    expect(errors).toHaveLength(0);
    expect(end).toStrictEqual({ _tag: "completed" });
  }),
);

it.effect("retries an overloaded provider and says so while it waits", () =>
  Effect.gen(function* () {
    const { errors, attempts } = yield* scenario({ failures: [providerFailure(529)] });

    expect(attempts).toBe(2);
    expect(errors.map((error) => error.phase)).toEqual(["retrying", "recovered"]);
    expect(errors[0]).toMatchObject({
      kind: "provider-overloaded",
      title: "Anthropic is overloaded",
      attempt: 1,
      maxAttempts: AGENT_STREAM_MAX_RETRIES + 1,
    });
  }),
);

it.effect("records one attempt span per try with the failure classification", () =>
  Effect.gen(function* () {
    const { attemptSpans } = yield* scenario({ failures: [providerFailure(529)] });

    expect(attemptSpans).toHaveLength(2);
    expect(attemptSpans[0]?.properties).toMatchObject({
      $ai_span_name: "agent_attempt",
      $ai_parent_id: "trace-test",
      $ai_input_state: { attempt: 1, provider: "AnthropicClaudeCode" },
      $ai_output_state: {
        retryable: true,
        provider_cause: "AIProviderOverloadedCause",
        already_emitted: false,
      },
      $ai_is_error: true,
      $ai_error: { tag: "AgentStreamAttemptFailure" },
      attempt: 1,
      max_attempts: AGENT_STREAM_MAX_RETRIES + 1,
    });
    expect(attemptSpans[1]?.properties).toMatchObject({ $ai_is_error: false, attempt: 2 });
    expect(attemptSpans[1]?.properties).not.toHaveProperty("$ai_output_state");
  }),
);

it.effect("never retries once chunks have already reached the client", () =>
  Effect.gen(function* () {
    const { errors, attempts } = yield* scenario({
      failures: [providerFailure(529)],
      chunksBeforeFailure: 2,
    });

    expect(attempts).toBe(1);
    expect(errors.map((error) => error.phase)).toEqual(["failed"]);
  }),
);

it.effect("does not retry a reached usage limit, it reports it", () =>
  Effect.gen(function* () {
    const { errors, attempts, end } = yield* scenario({
      failures: [
        providerFailure(429, {
          "anthropic-ratelimit-unified-status": "rejected",
          "anthropic-ratelimit-unified-representative-claim": "five_hour",
        }),
      ],
    });

    expect(attempts).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      kind: "provider-usage-limit",
      phase: "failed",
      retryable: false,
      failedStreamId: "stream-1",
    });
    expect(end).toMatchObject({ _tag: "failed", attempt: 1 });
    expect(
      Option.getOrUndefined(end._tag === "failed" ? end.providerCause : Option.none())?._tag,
    ).toBe("AIProviderUsageLimitReachedCause");
  }),
);

it.effect("does not retry rejected credentials", () =>
  Effect.gen(function* () {
    const { errors, attempts } = yield* scenario({ failures: [providerFailure(401)] });

    expect(attempts).toBe(1);
    expect(errors[0]).toMatchObject({ kind: "provider-credentials", phase: "failed" });
  }),
);

it.effect("gives up after the retry budget and reports the failure once", () =>
  Effect.gen(function* () {
    const { errors, attempts, end } = yield* scenario({
      failures: Array.from({ length: AGENT_STREAM_MAX_RETRIES + 1 }, () => providerFailure(529)),
      succeedAfterFailures: false,
    });

    expect(end._tag).toBe("failed");
    expect(attempts).toBe(AGENT_STREAM_MAX_RETRIES + 1);
    expect(errors.filter((error) => error.phase === "retrying")).toHaveLength(
      AGENT_STREAM_MAX_RETRIES,
    );
    expect(errors.at(-1)).toMatchObject({ phase: "failed" });
  }),
);

it.effect("surfaces a retryable failure at once when the caller allows no retries", () =>
  Effect.gen(function* () {
    const { errors, attempts, end, attemptSpans } = yield* scenario({
      failures: [providerFailure(529)],
      retryLimit: 0,
    });

    expect(attempts).toBe(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: "provider-overloaded", phase: "failed", attempt: 1 });
    expect(end).toMatchObject({ _tag: "failed", attempt: 1 });
    expect(attemptSpans).toHaveLength(1);
    expect(attemptSpans[0]?.properties).toMatchObject({
      $ai_output_state: { retryable: false, provider_cause: "AIProviderOverloadedCause" },
      max_attempts: 1,
    });
  }),
);

it.effect("counts attempts against the caller's retry limit", () =>
  Effect.gen(function* () {
    const { errors, attempts, end } = yield* scenario({
      failures: [providerFailure(529), providerFailure(529)],
      succeedAfterFailures: false,
      retryLimit: 1,
    });

    expect(attempts).toBe(2);
    expect(end).toMatchObject({ _tag: "failed", attempt: 2 });
    expect(errors.map((error) => error.phase)).toEqual(["retrying", "failed"]);
    expect(errors[0]).toMatchObject({ attempt: 1, maxAttempts: 2 });
  }),
);

it.effect("keeps one reconciled part rather than stacking a new one per attempt", () =>
  Effect.gen(function* () {
    const { writes } = yield* scenario({
      failures: [providerFailure(529), providerFailure(529)],
    });

    const ids = writes
      .filter((chunk) => chunk.type === "data-agentError")
      .map((chunk) => (chunk as { id?: string }).id);

    expect(new Set(ids).size).toBe(1);
  }),
);

const priorBillingFailure: AgentErrorData = {
  kind: "provider-billing",
  phase: "failed",
  provider: ModelProvider.OpenAICodex,
  title: "OpenAI needs billing attention",
  retryable: false,
};

const continuationScenario = (stream: Stream.Stream<Chunk, AiGenerationError>) =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];

    yield* runAgentStream({
      ...TURN,
      writer: collectingWriter(writes),
      provider: ModelProvider.OpenAICodex,
      priorFailure: priorBillingFailure,
      openStream: () => Effect.succeed(stream),
    });

    return errorParts(writes);
  }).pipe(Effect.scoped, provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer));

it.effect("rewrites a prior failure as recovered once the continuation streams cleanly", () =>
  Effect.gen(function* () {
    const errors = yield* continuationScenario(Stream.make(textChunk("ok")));

    expect(errors).toStrictEqual([{ ...priorBillingFailure, phase: "recovered" }]);
  }),
);

it.effect("keeps a declined continuation failed instead of calling it recovered", () =>
  Effect.gen(function* () {
    const declinedFinish = {
      type: "finish",
      finishReason: "content-filter" satisfies FinishReason,
    } as Chunk;
    const errors = yield* continuationScenario(Stream.make(declinedFinish));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: "provider-declined", phase: "failed" });
  }),
);

it.effect("keeps the new failure when a continuation fails again", () =>
  Effect.gen(function* () {
    const errors = yield* continuationScenario(Stream.fail(providerFailure(401)));

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: "provider-credentials", phase: "failed" });
  }),
);

const apiCallError = (status: number) =>
  new APICallError({
    message: "call failed",
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode: status,
  });

const errorPartScenario = (error: unknown) =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];
    const calls = yield* Ref.make(0);
    const writer = collectingWriter(writes);

    const openStream = () =>
      Effect.gen(function* () {
        const call = yield* Ref.updateAndGet(calls, (count) => count + 1);

        return call === 1
          ? failOnProviderErrorParts(Stream.make({ type: "error", error } as unknown as Chunk))
          : Stream.make(textChunk("ok"));
      });

    const fiber = yield* Effect.fork(
      runAgentStream({ ...TURN, writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    yield* Fiber.join(fiber);

    return { errors: errorParts(writes), attempts: yield* Ref.get(calls) };
  }).pipe(Effect.scoped, provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer));

it.effect("turns a provider error part into a classified failure and retries", () =>
  Effect.gen(function* () {
    const { errors, attempts } = yield* errorPartScenario(apiCallError(529));

    expect(attempts).toBe(2);
    expect(errors.map((error) => error.phase)).toEqual(["retrying", "recovered"]);
    expect(errors[0]).toMatchObject({ kind: "provider-overloaded" });
  }),
);

it.effect("classifies the last provider failure behind SDK retry exhaustion", () =>
  Effect.gen(function* () {
    const { errors, attempts } = yield* errorPartScenario(
      new RetryError({
        message: "Failed after 3 attempts.",
        reason: "maxRetriesExceeded",
        errors: [apiCallError(529), apiCallError(529), apiCallError(401)],
      }),
    );

    expect(attempts).toBe(1);
    expect(errors[0]).toMatchObject({ kind: "provider-credentials", phase: "failed" });
  }),
);

it.effect("still retries when only protocol chunks preceded the failure", () =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];
    const calls = yield* Ref.make(0);
    const writer = collectingWriter(writes);

    const openStream = () =>
      Effect.gen(function* () {
        const call = yield* Ref.updateAndGet(calls, (count) => count + 1);

        return call === 1
          ? Stream.concat(
              Stream.make({ type: "start" } as Chunk, { type: "start-step" } as Chunk),
              Stream.fail(providerFailure(529)),
            )
          : Stream.make(textChunk("ok"));
      });

    const fiber = yield* Effect.fork(
      runAgentStream({ ...TURN, writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    yield* Fiber.join(fiber);

    const errors = errorParts(writes);

    expect(yield* Ref.get(calls)).toBe(2);
    expect(errors.map((error) => error.phase)).toEqual(["retrying", "recovered"]);
  }).pipe(Effect.scoped, provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer)),
);

const finishChunk = (finishReason: FinishReason): Chunk => ({ type: "finish", finishReason });

const BARE_FINISH_CHUNK: Chunk = { type: "finish" };

const chunkScenario = (chunks: readonly Chunk[]) =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];
    const calls = yield* Ref.make(0);
    const writer = collectingWriter(writes);

    const openStream = () =>
      Effect.gen(function* () {
        yield* Ref.update(calls, (count) => count + 1);

        return Stream.fromIterable(chunks);
      });

    const fiber = yield* Effect.fork(
      runAgentStream({ ...TURN, writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    const end = yield* Fiber.join(fiber);

    return { writes, end, errors: errorParts(writes), attempts: yield* Ref.get(calls) };
  }).pipe(Effect.scoped, provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer));

it.effect("shows a declined reply as a failed error part ahead of the finish chunk", () =>
  Effect.gen(function* () {
    const { writes, errors, attempts, end } = yield* chunkScenario([
      textChunk("declined"),
      finishChunk("content-filter"),
    ]);

    expect(attempts).toBe(1);
    expect(end).toStrictEqual({ _tag: "declined" });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: "provider-declined", phase: "failed" });
    expect(writes.findIndex((chunk) => chunk.type === "data-agentError")).toBeLessThan(
      writes.findIndex((chunk) => chunk.type === "finish"),
    );
  }),
);

it.effect("leaves a normal finish alone", () =>
  Effect.gen(function* () {
    const { errors } = yield* chunkScenario([textChunk("ok"), finishChunk("stop")]);

    expect(errors).toHaveLength(0);
  }),
);

it.effect("leaves a finish chunk that carries no reason alone", () =>
  Effect.gen(function* () {
    const { errors } = yield* chunkScenario([textChunk("ok"), BARE_FINISH_CHUNK]);

    expect(errors).toHaveLength(0);
  }),
);

it.effect("releases an in-flight attempt when the turn scope closes", () =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];
    const writer = collectingWriter(writes);
    const released = yield* Ref.make(false);

    const openStream = () =>
      Effect.as(
        Effect.addFinalizer(() => Ref.set(released, true)),
        Stream.never as Stream.Stream<Chunk, AiGenerationError>,
      );

    const turnScope = yield* Scope.make();

    const fiber = yield* Effect.fork(
      runAgentStream({
        ...TURN,
        writer,
        provider: ModelProvider.AnthropicClaudeCode,
        openStream,
      }).pipe(Effect.provideService(Scope.Scope, turnScope)),
    );

    yield* Effect.yieldNow();
    expect(yield* Ref.get(released)).toBe(false);

    yield* Scope.close(turnScope, Exit.void);

    expect(yield* Ref.get(released)).toBe(true);

    yield* Fiber.interrupt(fiber);
  }).pipe(provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer)),
);

it.effect("logs a final failure with the turn ids and the safe cause text", () => {
  const logged: Array<unknown> = [];
  const collect = Logger.make(({ message }) => {
    logged.push(message);
  });

  return Effect.gen(function* () {
    yield* scenario({
      failures: [providerFailure(400)],
      succeedAfterFailures: false,
      retryLimit: 0,
    });

    expect(logged).toContainEqual([
      "Agent stream failed",
      expect.objectContaining({
        conversationId: TURN.conversationId,
        streamId: TURN.streamId,
        errorTag: "AiMessageStreamOpaqueCause",
        errorMessage: "stream failed",
        errorDetail: ["call failed"],
      }),
    ]);
  }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, collect)));
});
