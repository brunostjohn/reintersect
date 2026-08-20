import type { InferUIMessageChunk, UIMessageStreamWriter } from "ai";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import { it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { AiGenerationError, AiMessageStreamOpaqueCause } from "@reintersect/effect/errors";
import { APICallError, RetryError } from "ai";
import { Duration, Effect, Fiber, Option, Ref, Stream, TestClock } from "effect";
import { expect } from "vitest";
import { AGENT_STREAM_MAX_RETRIES, failOnProviderErrorParts, runAgentStream } from "./agentStream";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

const RETRY_WINDOW = Duration.minutes(1);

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
}

const scenario = ({
  failures,
  chunksBeforeFailure = 0,
  succeedAfterFailures = true,
}: ScenarioOptions) =>
  Effect.gen(function* () {
    const writes: Chunk[] = [];
    const calls = yield* Ref.make(0);
    const writer = collectingWriter(writes);

    const openStream = Effect.gen(function* () {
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
      runAgentStream({ writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    yield* Fiber.join(fiber);

    return { writes, errors: errorParts(writes), attempts: yield* Ref.get(calls) };
  }).pipe(Effect.scoped);

it.effect("writes chunks straight through when nothing goes wrong", () =>
  Effect.gen(function* () {
    const { writes, errors } = yield* scenario({ failures: [] });

    expect(writes).toHaveLength(1);
    expect(errors).toHaveLength(0);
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
    const { errors, attempts } = yield* scenario({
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
    });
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
    const { errors, attempts } = yield* scenario({
      failures: Array.from({ length: AGENT_STREAM_MAX_RETRIES + 1 }, () => providerFailure(529)),
      succeedAfterFailures: false,
    });

    expect(attempts).toBe(AGENT_STREAM_MAX_RETRIES + 1);
    expect(errors.filter((error) => error.phase === "retrying")).toHaveLength(
      AGENT_STREAM_MAX_RETRIES,
    );
    expect(errors.at(-1)).toMatchObject({ phase: "failed" });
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

    const openStream = Effect.gen(function* () {
      const call = yield* Ref.updateAndGet(calls, (count) => count + 1);

      return call === 1
        ? failOnProviderErrorParts(Stream.make({ type: "error", error } as unknown as Chunk))
        : Stream.make(textChunk("ok"));
    });

    const fiber = yield* Effect.fork(
      runAgentStream({ writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    yield* Fiber.join(fiber);

    return { errors: errorParts(writes), attempts: yield* Ref.get(calls) };
  }).pipe(Effect.scoped);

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

    const openStream = Effect.gen(function* () {
      const call = yield* Ref.updateAndGet(calls, (count) => count + 1);

      return call === 1
        ? Stream.concat(
            Stream.make({ type: "start" } as Chunk, { type: "start-step" } as Chunk),
            Stream.fail(providerFailure(529)),
          )
        : Stream.make(textChunk("ok"));
    });

    const fiber = yield* Effect.fork(
      runAgentStream({ writer, provider: ModelProvider.AnthropicClaudeCode, openStream }),
    );

    yield* TestClock.adjust(RETRY_WINDOW);
    yield* Fiber.join(fiber);

    const errors = errorParts(writes);

    expect(yield* Ref.get(calls)).toBe(2);
    expect(errors.map((error) => error.phase)).toEqual(["retrying", "recovered"]);
  }).pipe(Effect.scoped),
);
