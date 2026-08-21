import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { currentTraceContext, traceContextLinks } from "./traceContext";

const LINKED_TRACE_CONTEXT = {
  sampled: true,
  spanId: "2222222222222222",
  traceId: "22222222222222222222222222222222",
};

describe("trace context", () => {
  it.effect("captures the current Effect span as primitive metadata", () =>
    Effect.gen(function* () {
      const capture = Effect.fn("traceContext.capture.test")(function* (_input: string) {
        return yield* currentTraceContext;
      });
      const traceContext = Option.getOrThrow(yield* capture("test"));

      expect(traceContext.traceId).toMatch(/^[0-9a-f]{32}$/u);
      expect(traceContext.spanId).toMatch(/^[0-9a-f]{16}$/u);
      expect(traceContext.sampled).toBe(true);
    }),
  );

  it.effect("yields nothing when the tracer is disabled, rather than a noop placeholder", () =>
    Effect.gen(function* () {
      const captured = yield* currentTraceContext;

      expect(Option.isNone(captured)).toBe(true);
    }).pipe(Effect.withTracerEnabled(false)),
  );

  it("creates links only from valid trace metadata", () => {
    const [link] = traceContextLinks(LINKED_TRACE_CONTEXT);

    expect(link?.span).toMatchObject(LINKED_TRACE_CONTEXT);
    expect(
      traceContextLinks({ ...LINKED_TRACE_CONTEXT, traceId: "private-untrusted-value" }),
    ).toEqual([]);
    expect(traceContextLinks({ ...LINKED_TRACE_CONTEXT, traceId: "0".repeat(32) })).toEqual([]);
    expect(traceContextLinks({ ...LINKED_TRACE_CONTEXT, spanId: "0".repeat(16) })).toEqual([]);
    expect(traceContextLinks(undefined)).toEqual([]);
  });
});
