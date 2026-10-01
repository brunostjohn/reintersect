import { Tracer as OtelTracer } from "@effect/opentelemetry";
import { expect, it } from "@effect/vitest";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { getSpanDescendants } from "@sentry/node";
import { SentrySpanProcessor } from "@sentry/opentelemetry";
import { Effect, Exit, Layer } from "effect";
import { withCallEventSpan } from "./eventSpan";

it.effect(
  "ends linked event trees on success, failure, and interruption while the call remains open",
  () => {
    const exporter = new InMemorySpanExporter();
    const provider = new NodeTracerProvider({
      spanProcessors: [new SentrySpanProcessor(), new SimpleSpanProcessor(exporter)],
    });
    const telemetry = OtelTracer.layerWithoutOtelTracer.pipe(
      Layer.provide(Layer.succeed(OtelTracer.OtelTracer, provider.getTracer("event-span-test"))),
    );

    return Effect.gen(function* () {
      const call = yield* OtelTracer.currentOtelSpan;

      yield* Effect.void.pipe(Effect.withSpan("event.child"), withCallEventSpan("event.success"));
      const failure = yield* Effect.fail("expected").pipe(
        withCallEventSpan("event.failure"),
        Effect.exit,
      );
      const interrupted = yield* Effect.interrupt.pipe(
        withCallEventSpan("event.interrupted"),
        Effect.exit,
      );

      expect(failure).toEqual(Exit.fail("expected"));
      expect(Exit.isInterrupted(interrupted)).toBe(true);

      const spans = exporter.getFinishedSpans();
      const events = spans.filter(({ name }) => name !== "event.child");
      const success = spans.find(({ name }) => name === "event.success");
      const child = spans.find(({ name }) => name === "event.child");

      expect(events).toHaveLength(3);
      expect(events.every((span) => span.parentSpanContext === undefined)).toBe(true);
      expect(
        events.every((span) => span.links[0]?.context.traceId === call.spanContext().traceId),
      ).toBe(true);
      expect(
        events.every((span) => span.links[0]?.context.spanId === call.spanContext().spanId),
      ).toBe(true);
      expect(child?.parentSpanContext?.spanId).toBe(success?.spanContext().spanId);
      expect(child?.spanContext().traceId).toBe(success?.spanContext().traceId);
      expect(getSpanDescendants(call)).toHaveLength(1);
    }).pipe(
      Effect.withSpan("call.run"),
      Effect.provide(telemetry),
      Effect.ensuring(Effect.promise(() => provider.shutdown())),
    );
  },
);
