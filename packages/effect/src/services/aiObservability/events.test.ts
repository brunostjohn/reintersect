import type { AiObservabilitySettings, AiTraceContext } from "#services/aiObservability/types";
import { describe, expect, it } from "vitest";
import { buildSpanEvent } from "./events";

const TRACE = {
  traceId: "trace-1",
  name: "agent_turn",
  enabled: true,
  distinctId: "user-1",
  groups: { organization: "org-1" },
  properties: {},
  source: "local",
  startedAt: 0,
  outputState: undefined,
} as unknown as AiTraceContext;

const settings = (privacyMode: boolean): AiObservabilitySettings => ({
  privacyMode,
  source: "local",
});

const toolSpan = (privacyMode: boolean) =>
  buildSpanEvent({
    trace: TRACE,
    settings: settings(privacyMode),
    options: {
      trace: TRACE,
      name: "ReadFile",
      spanId: "call-1",
      input: { path: "README.md" },
      output: { lines: 12 },
      latencyMs: 12,
      properties: { tool_input: '{"path":"README.md"}', tool_output: '{"lines":12}' },
    },
  });

describe("buildSpanEvent", () => {
  it("keeps the bounded tool properties while privacy mode strips the raw states", () => {
    const { properties } = toolSpan(true);

    expect(properties).toMatchObject({
      $ai_span_name: "ReadFile",
      tool_input: '{"path":"README.md"}',
      tool_output: '{"lines":12}',
    });
    expect(properties).not.toHaveProperty("$ai_input_state");
    expect(properties).not.toHaveProperty("$ai_output_state");
  });

  it("carries the raw states as well when privacy mode is off", () => {
    const { properties } = toolSpan(false);

    expect(properties).toMatchObject({
      $ai_input_state: { path: "README.md" },
      $ai_output_state: { lines: 12 },
      tool_input: '{"path":"README.md"}',
    });
  });
});
