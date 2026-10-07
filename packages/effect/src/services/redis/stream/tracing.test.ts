import type {
  MutexEvent,
  MutexTransitionResult,
} from "#services/redis/synchronization/mutex/protocol";
import type { ActiveRedisMutexLease } from "#services/redis/synchronization/mutex/scopedLease";
import type { RawRedisStreamReadResult, RedisStreamTransport } from "./transport";
import { Tracer as OtelTracer } from "@effect/opentelemetry";
import { expect, it } from "@effect/vitest";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { getSpanDescendants } from "@sentry/node";
import { SentrySpanProcessor } from "@sentry/opentelemetry";
import { Array, Effect, Exit, Layer, Mailbox, Option, Queue, Ref, Schema, TestClock } from "effect";
import { makeRedisMutexAcquisition } from "#services/redis/synchronization/mutex/acquisition";
import { registerRedisMutexScopedLease } from "#services/redis/synchronization/mutex/scopedLease";
import { withLinkedRootSpan } from "#utils/traceContext";
import { attachReadyRedisStreamMailbox } from "./mailboxReader";

const telemetryFixture = () => {
  const exporter = new InMemorySpanExporter();
  const provider = new NodeTracerProvider({
    spanProcessors: [new SentrySpanProcessor(), new SimpleSpanProcessor(exporter)],
  });
  const layer = OtelTracer.layerWithoutOtelTracer.pipe(
    Layer.provide(Layer.succeed(OtelTracer.OtelTracer, provider.getTracer("redis-retention-test"))),
  );

  return { exporter, provider, layer };
};

it.effect("bounds mailbox read trees and releases the reader when its scope ends", () => {
  const { exporter, provider, layer } = telemetryFixture();

  return Effect.gen(function* () {
    const parent = yield* OtelTracer.currentOtelSpan;
    const entries = yield* Queue.unbounded<RawRedisStreamReadResult>();
    const released = yield* Ref.make(0);

    const reader = {
      exists: () => Effect.succeed(true),
      xrange: () => Effect.succeed([]),
      xread: Effect.fn("test.transport.xread")(() => Queue.take(entries)),
    };
    const unused = () => Effect.dieMessage("Unexpected transport operation");
    const transport: RedisStreamTransport = {
      ...reader,
      reader: Effect.acquireRelease(Effect.succeed(reader), () =>
        Ref.update(released, (count) => count + 1),
      ),
      eval: unused,
      pexpire: unused,
      xadd: unused,
      xdel: unused,
      xlen: unused,
      xrevrange: unused,
      xtrim: unused,
    };

    yield* Effect.gen(function* () {
      const mailbox = yield* attachReadyRedisStreamMailbox({
        transport,
        key: "events",
        decodeMessage: Schema.decodeUnknown(Schema.String),
        decodeExit: () => Effect.succeed(Exit.void),
      });

      yield* Effect.forEach(Array.range(1, 100), (index) =>
        Effect.gen(function* () {
          yield* Queue.offer(entries, [
            [
              "events",
              [[`${index}-0`, ["generation", "g", "kind", "message", "payload", "message"]]],
            ],
          ]);
          expect(yield* mailbox.take).toBe("message");
        }),
      );

      expect(getSpanDescendants(parent).length).toBeLessThan(10);
    }).pipe(Effect.scoped);

    expect(yield* Ref.get(released)).toBe(1);
    const reads = exporter
      .getFinishedSpans()
      .filter(({ name }) => name === "RedisClientService.stream.mailbox.read");
    expect(reads.length).toBeGreaterThanOrEqual(100);
    expect(reads.every(({ parentSpanContext }) => parentSpanContext === undefined)).toBe(true);
  }).pipe(
    Effect.withSpan("mailbox.owner"),
    Effect.provide(layer),
    Effect.ensuring(Effect.promise(() => provider.shutdown())),
  );
});

it.effect("ends each failed lease acquisition independently before retrying", () => {
  const { exporter, provider, layer } = telemetryFixture();

  return Effect.gen(function* () {
    const parent = yield* OtelTracer.currentOtelSpan;
    const attempts = yield* Ref.make(0);

    const state = {
      status: "locked",
      acquisitionId: "owner",
      unlockId: "owner",
      leaseUntil: 61_000,
    } as const;
    const event: MutexEvent = {
      type: "renew",
      operationId: "operation",
      accepted: true,
      reason: "renewed",
      state,
    };
    const attach = Effect.gen(function* () {
      const mailbox = yield* Mailbox.make<MutexEvent>();

      yield* Effect.addFinalizer(() => mailbox.shutdown.pipe(Effect.asVoid));
      yield* mailbox.offerAll([event, { ...event, operationId: "next" }]);
      return mailbox;
    });
    const transition = Effect.fn("test.mutex.transition")(() =>
      Ref.updateAndGet(attempts, (count) => count + 1).pipe(
        Effect.map(
          (count): MutexTransitionResult => ({
            accepted: count === 100,
            reason: "test",
            operationId: "operation",
            now: 1000,
            state,
          }),
        ),
      ),
    );
    const acquisition = makeRedisMutexAcquisition({ id: "lease", mailbox: { attach }, transition });

    expect(yield* acquisition.acquireWhenAvailable).toBeDefined();
    expect(yield* Ref.get(attempts)).toBe(100);
    expect(getSpanDescendants(parent)).toHaveLength(1);
    const finished = exporter.getFinishedSpans();
    const roots = finished.filter(({ name }) => name === "RedisMutex.acquireAttempt");
    expect(roots).toHaveLength(100);
    expect(roots.every(({ parentSpanContext }) => parentSpanContext === undefined)).toBe(true);
    expect(
      roots.every(({ links }) => links[0]?.context.traceId === parent.spanContext().traceId),
    ).toBe(true);
  }).pipe(
    Effect.withSpan("lease.owner"),
    Effect.provide(layer),
    Effect.ensuring(Effect.promise(() => provider.shutdown())),
  );
});

it.effect("keeps lease renewals bounded and releases the lease on scope exit", () => {
  const { exporter, provider, layer } = telemetryFixture();

  return Effect.gen(function* () {
    const parent = yield* OtelTracer.currentOtelSpan;
    const renewals = yield* Ref.make(0);
    const releases = yield* Ref.make(0);
    const activeLease = yield* Ref.make(Option.none<ActiveRedisMutexLease>());

    yield* Effect.gen(function* () {
      const ownerFiber = yield* Effect.forkScoped(Effect.never);
      const renew = Ref.update(renewals, (count) => count + 1).pipe(Effect.withSpan("test.renew"));

      yield* registerRedisMutexScopedLease({
        acquisitionId: "acquisition",
        activeLease,
        id: "lease",
        ownerFiber,
        release: Ref.update(releases, (count) => count + 1),
        renew,
      });
      yield* Effect.forEach(Array.range(1, 10), (count) =>
        Effect.gen(function* () {
          yield* TestClock.adjust("20 seconds");
          yield* Ref.get(renewals).pipe(Effect.repeat({ until: (renewed) => renewed === count }));
        }),
      );

      expect(getSpanDescendants(parent).length).toBeLessThan(5);
    }).pipe(Effect.scoped);

    expect(yield* Ref.get(releases)).toBe(1);
    expect(Option.isNone(yield* Ref.get(activeLease))).toBe(true);
    const roots = exporter
      .getFinishedSpans()
      .filter(({ name }) => name === "RedisMutex.renewAttempt");
    expect(roots).toHaveLength(10);
    expect(roots.every(({ parentSpanContext }) => parentSpanContext === undefined)).toBe(true);
  }).pipe(
    Effect.withSpan("renewal.owner"),
    Effect.provide(layer),
    Effect.ensuring(Effect.promise(() => provider.shutdown())),
  );
});

it.effect(
  "ends linked roots on failure and interruption without retaining them under their caller",
  () => {
    const { exporter, provider, layer } = telemetryFixture();

    return Effect.gen(function* () {
      const parent = yield* OtelTracer.currentOtelSpan;

      const failed = yield* Effect.fail("expected").pipe(
        withLinkedRootSpan("failed.iteration"),
        Effect.exit,
      );
      const interrupted = yield* Effect.interrupt.pipe(
        withLinkedRootSpan("interrupted.iteration"),
        Effect.exit,
      );

      expect(failed).toEqual(Exit.fail("expected"));
      expect(Exit.isInterrupted(interrupted)).toBe(true);
      expect(getSpanDescendants(parent)).toHaveLength(1);
      const finished = exporter.getFinishedSpans();
      expect(finished).toHaveLength(2);
      expect(finished.every(({ parentSpanContext }) => parentSpanContext === undefined)).toBe(true);
      expect(
        finished.every(({ links }) => links[0]?.context.spanId === parent.spanContext().spanId),
      ).toBe(true);
    }).pipe(
      Effect.withSpan("iteration.owner"),
      Effect.provide(layer),
      Effect.ensuring(Effect.promise(() => provider.shutdown())),
    );
  },
);
