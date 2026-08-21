import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { externalSpanFromTraceparent } from "./traceparent";

const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";
const SPAN_ID = "b7ad6b7169203331";

describe("externalSpanFromTraceparent", () => {
  it("adopts a sampled W3C traceparent as an external span", () => {
    const span = Option.getOrThrow(externalSpanFromTraceparent(`00-${TRACE_ID}-${SPAN_ID}-01`));

    expect(span).toMatchObject({ traceId: TRACE_ID, spanId: SPAN_ID, sampled: true });
  });

  it("preserves an unsampled flag so the whole chain agrees", () => {
    const span = Option.getOrThrow(externalSpanFromTraceparent(`00-${TRACE_ID}-${SPAN_ID}-00`));

    expect(span.sampled).toBe(false);
  });

  it("accepts trailing fields from a future traceparent version", () => {
    const span = Option.getOrThrow(
      externalSpanFromTraceparent(`01-${TRACE_ID}-${SPAN_ID}-01-future`),
    );

    expect(span).toMatchObject({ traceId: TRACE_ID, spanId: SPAN_ID, sampled: true });
  });

  it.each([
    ["an invalid version", `ff-${TRACE_ID}-${SPAN_ID}-01`],
    ["an all-zero trace id", `00-${"0".repeat(32)}-${SPAN_ID}-01`],
    ["an all-zero span id", `00-${TRACE_ID}-${"0".repeat(16)}-01`],
    ["uppercase hex", `00-${TRACE_ID.toUpperCase()}-${SPAN_ID}-01`],
    ["a truncated trace id", `00-${TRACE_ID.slice(1)}-${SPAN_ID}-01`],
    ["an untrusted value", "private-untrusted-value"],
    ["an empty value", ""],
  ])("rejects %s", (_label, traceparent) => {
    expect(externalSpanFromTraceparent(traceparent)).toStrictEqual(Option.none());
  });

  it.each([
    ["a missing value", undefined],
    ["a null value", null],
    ["a structured value", { traceparent: `00-${TRACE_ID}-${SPAN_ID}-01` }],
  ])("rejects %s", (_label, value) => {
    expect(externalSpanFromTraceparent(value)).toStrictEqual(Option.none());
  });
});
