import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { hasUnansweredToolCall } from "./unansweredToolCalls";

const call = (toolCallId: string): ModelMessage => ({
  role: "assistant",
  content: [{ type: "tool-call", toolCallId, toolName: "Search", input: { query: "q" } }],
});

const result = (toolCallId: string): ModelMessage => ({
  role: "tool",
  content: [
    { type: "tool-result", toolCallId, toolName: "Search", output: { type: "text", value: "ok" } },
  ],
});

describe("hasUnansweredToolCall", () => {
  it("is false for a history without tool traffic", () => {
    expect(
      hasUnansweredToolCall([
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
      ]),
    ).toBe(false);
  });

  it("is false when every call has a result", () => {
    expect(hasUnansweredToolCall([call("a"), result("a"), call("b"), result("b")])).toBe(false);
  });

  it("is true when the trailing call has no result", () => {
    expect(hasUnansweredToolCall([call("a"), result("a"), call("b")])).toBe(true);
  });

  it("accepts a provider-executed result carried on the assistant message", () => {
    const providerExecuted: ModelMessage = {
      role: "assistant",
      content: [
        { type: "tool-call", toolCallId: "p", toolName: "Search", input: {} },
        {
          type: "tool-result",
          toolCallId: "p",
          toolName: "Search",
          output: { type: "text", value: "done" },
        },
      ],
    };

    expect(hasUnansweredToolCall([providerExecuted])).toBe(false);
  });
});
