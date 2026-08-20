import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import * as Sentry from "@sentry/node";
import { Effect, Runtime } from "effect";
import { describe, expect, test } from "vitest";
import { isTelemetryExporterRequest, makeGlobalNodeTelemetryLayer } from "./telemetry";

describe("makeGlobalNodeTelemetryLayer", () => {
  test("identifies telemetry exporter requests", () => {
    expect(isTelemetryExporterRequest({ hostname: "api.axiom.co" })).toBe(true);
    expect(isTelemetryExporterRequest({ host: "api.axiom.co:443" })).toBe(true);
    expect(isTelemetryExporterRequest({ hostname: "o123.ingest.us.sentry.io" })).toBe(true);
    expect(isTelemetryExporterRequest({ host: "o123.ingest.us.sentry.io:443" })).toBe(true);
    expect(isTelemetryExporterRequest({ hostname: null })).toBe(false);
    expect(isTelemetryExporterRequest({ hostname: "api.example.com" })).toBe(false);
  });

  test("exports Effect and Sentry spans through one provider", async () => {
    const exporter = new InMemorySpanExporter();
    const telemetry = makeGlobalNodeTelemetryLayer({
      serviceName: "telemetry-test",
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    });

    Sentry.init({ dsn: undefined, skipOpenTelemetrySetup: true, tracesSampleRate: 1 });

    await Effect.gen(function* () {
      yield* Effect.promise(() =>
        Sentry.startSpan({ name: "sentry.child", op: "test" }, async () => undefined),
      ).pipe(Effect.withSpan("effect.root"));

      const runtime = yield* Effect.runtime<never>();

      yield* Effect.promise(() =>
        Sentry.startSpan({ name: "sentry.root", op: "test" }, async () => {
          await Runtime.runPromise(runtime)(Effect.void.pipe(Effect.withSpan("effect.child")));
        }),
      );
    }).pipe(Effect.provide(telemetry), Effect.scoped, Effect.runPromise);

    const spans = exporter.getFinishedSpans();
    const root = spans.find(({ name }) => name === "effect.root");
    const child = spans.find(({ name }) => name === "sentry.child");
    const sentryRoot = spans.find(({ name }) => name === "sentry.root");
    const effectChild = spans.find(({ name }) => name === "effect.child");

    expect(root?.parentSpanContext).toBeUndefined();
    expect(child?.parentSpanContext?.spanId).toBe(root?.spanContext().spanId);
    expect(child?.spanContext().traceId).toBe(root?.spanContext().traceId);
    expect(sentryRoot?.parentSpanContext).toBeUndefined();
    expect(effectChild?.parentSpanContext?.spanId).toBe(sentryRoot?.spanContext().spanId);
    expect(effectChild?.spanContext().traceId).toBe(sentryRoot?.spanContext().traceId);
  });

  test("reuses an already registered provider under vitest", () => {
    const register = () =>
      makeGlobalNodeTelemetryLayer({
        serviceName: "telemetry-test-duplicate",
        spanProcessors: [new SimpleSpanProcessor(new InMemorySpanExporter())],
      });

    register();

    expect(register).not.toThrow();
  });
});
