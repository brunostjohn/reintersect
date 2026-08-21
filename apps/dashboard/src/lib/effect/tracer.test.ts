import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";

const SENTRY_SPAN = Symbol.for("@sentry/effect.SentrySpan");

const spanOfRuntime = async (isDev: boolean) => {
  vi.resetModules();
  vi.doMock("$lib/utils", () => ({ dev: isDev }));

  const { BrowserTracerLayer } = await import("./tracer");
  const runtime = ManagedRuntime.make(Layer.mergeAll(BrowserTracerLayer));
  const span = await runtime.runPromise(Effect.withSpan("dashboard.probe")(Effect.currentSpan));

  await runtime.dispose();
  return span;
};

describe("browser tracer layer", () => {
  it("routes deployed Effect spans through Sentry, so every transport propagates the page trace", async () => {
    const span = await spanOfRuntime(false);

    expect(SENTRY_SPAN in span).toBe(true);
    expect(span.traceId).toMatch(/^[0-9a-f]{32}$/u);
  });

  it("keeps the native tracer in dev, where an uninitialised Sentry would unsample every trace", async () => {
    const span = await spanOfRuntime(true);

    expect(SENTRY_SPAN in span).toBe(false);
    expect(span.sampled).toBe(true);
  });
});
