import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { currentJobTraceContext, jobTraceLinks } from "./traceContext";

const LINKED_TRACE_CONTEXT = {
  sampled: true,
  spanId: "2222222222222222",
  traceId: "22222222222222222222222222222222",
};

describe("job trace context", () => {
  it.effect("captures the current Effect span as primitive queue metadata", () =>
    Effect.gen(function* () {
      const schedule = Effect.fn("backgroundJobs.scheduleJob.test")(function* (_jobId: string) {
        return yield* currentJobTraceContext;
      });
      const traceContext = Option.getOrThrow(yield* schedule("test-job"));

      expect(traceContext.traceId).toMatch(/^[0-9a-f]{32}$/u);
      expect(traceContext.spanId).toMatch(/^[0-9a-f]{16}$/u);
      expect(traceContext.sampled).toBe(true);
    }),
  );

  it("creates links only from valid trace metadata", () => {
    const [link] = jobTraceLinks(LINKED_TRACE_CONTEXT);

    expect(link?.span).toMatchObject(LINKED_TRACE_CONTEXT);
    expect(jobTraceLinks({ ...LINKED_TRACE_CONTEXT, traceId: "private-untrusted-value" })).toEqual(
      [],
    );
  });
});
