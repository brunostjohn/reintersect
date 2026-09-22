import type { PostHogTelemetryOptions } from "./types";
import { describe, expect, it } from "vitest";
import { spanFromToolEnd, type ToolEndEvent } from "./events";

const OPTIONS: PostHogTelemetryOptions = {
  modelProvider: "AnthropicClaudeCode",
  spanName: "agent_step",
  properties: { feature: "agent" },
};

const FILE_BODY = "line one of the private file\nline two of the private file\n".repeat(30);

interface ToolEventOptions {
  readonly toolName?: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly error?: unknown;
}

const toolEvent = ({ toolName = "ReadFile", input, output, error }: ToolEventOptions) =>
  ({
    callId: "call-generation-1",
    toolExecutionMs: 12,
    messages: [],
    toolContext: undefined,
    toolCall: { type: "tool-call", toolCallId: "call-1", toolName, input, dynamic: false },
    toolOutput:
      error === undefined
        ? { type: "tool-result", output }
        : { type: "tool-error", error, output: undefined },
  }) as unknown as ToolEndEvent;

const span = (event: ToolEndEvent, options: PostHogTelemetryOptions = OPTIONS) =>
  spanFromToolEnd({
    options,
    trace: undefined,
    event,
    parentId: "generation-1",
    step: 2,
    endedAt: 100,
  });

describe("spanFromToolEnd", () => {
  it("records the bounded tool input and output on the span", () => {
    const { properties } = span(
      toolEvent({ input: { path: "README.md", limit: 40 }, output: { lines: 12 } }),
    );

    expect(properties).toMatchObject({
      feature: "agent",
      step: 2,
      tool_dynamic: false,
      tool_connector: false,
    });
    expect(properties?.tool_input).toContain("README.md");
    expect(properties?.tool_output).toContain("lines");
    expect(properties).not.toHaveProperty("tool_error_code");
  });

  it("never records a file body carried on a content key", () => {
    const { properties } = span(
      toolEvent({
        toolName: "WriteFile",
        input: { path: "docs/plan.md", content: FILE_BODY },
        output: { bytes: FILE_BODY.length },
      }),
    );

    expect(properties?.tool_input).toContain("docs/plan.md");
    expect(properties?.tool_input).not.toContain("private file");
    expect(properties?.tool_input).toContain("[Redacted]");
  });

  it("records the error tag instead of the message when the tool fails", () => {
    const failure = Object.assign(new Error("the sandbox is gone"), {
      name: "CodingEnvironmentUnavailableError",
    });

    const { properties } = span(toolEvent({ input: { path: "README.md" }, error: failure }));

    expect(properties?.tool_error_code).toBe("CodingEnvironmentUnavailableError");
    expect(properties).not.toHaveProperty("tool_output");
  });

  it("falls back to an unknown error code for an unnamed failure", () => {
    const { properties } = span(toolEvent({ input: {}, error: "exploded" }));

    expect(properties?.tool_error_code).toBe("unknown");
  });

  it("flags a connector tool without changing the dynamic flag", () => {
    const { properties } = span(toolEvent({ toolName: "ExecuteConnectorTools", input: {} }), {
      ...OPTIONS,
      isConnectorTool: (name) => name === "ExecuteConnectorTools",
    });

    expect(properties).toMatchObject({ tool_connector: true, tool_dynamic: false });
  });
});
