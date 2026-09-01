import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { traceIdOf, withTraceId } from "./traceMetadata";

const message: AgentUIMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [],
  metadata: { timing: { startedAt: 1, steps: [] } },
};

describe("traceMetadata", () => {
  it("stamps the trace id next to the existing metadata", () => {
    const stamped = withTraceId(message, "stream-1");

    expect(stamped.metadata).toStrictEqual({
      timing: { startedAt: 1, steps: [] },
      traceId: "stream-1",
    });
    expect(traceIdOf(stamped)).toStrictEqual(Option.some("stream-1"));
  });

  it("reads the trace id from persisted JSON and tolerates foreign shapes", () => {
    expect(traceIdOf({ metadata: { traceId: "stream-2" }, parts: [] })).toStrictEqual(
      Option.some("stream-2"),
    );
    expect(traceIdOf(message)).toStrictEqual(Option.none());
    expect(traceIdOf({ metadata: null })).toStrictEqual(Option.none());
    expect(traceIdOf(null)).toStrictEqual(Option.none());
    expect(traceIdOf("nope")).toStrictEqual(Option.none());
  });
});
