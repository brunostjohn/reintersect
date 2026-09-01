import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";
import { assistantResponseSummary } from "./assistantResponseSummary";

const message = (parts: AgentUIMessage["parts"]): AgentUIMessage => ({
  id: "assistant-1",
  role: "assistant",
  parts,
});

describe("assistantResponseSummary", () => {
  it("joins the assistant text into one output message", () => {
    expect(
      assistantResponseSummary(
        message([
          { type: "step-start" },
          { type: "text", text: "Hello" },
          { type: "reasoning", text: "thinking" },
          { type: "text", text: "world" },
        ]),
      ),
    ).toStrictEqual({
      output: [{ role: "assistant", content: "Hello\n\nworld" }],
      error: undefined,
    });
  });

  it("marks a failed error card as the trace error", () => {
    expect(
      assistantResponseSummary(
        message([
          { type: "text", text: "partial" },
          {
            type: "data-agentError",
            id: AGENT_ERROR_PART_ID,
            data: {
              kind: "provider-overloaded",
              phase: "failed",
              provider: "AnthropicClaudeCode",
              title: "Anthropic is overloaded",
              detail: "Try again in a moment.",
              retryable: true,
            },
          },
        ]),
      ),
    ).toStrictEqual({
      output: [{ role: "assistant", content: "partial" }],
      error: {
        tag: "provider-overloaded",
        message: "Anthropic is overloaded: Try again in a moment.",
      },
    });
  });

  it("ignores recovered error cards", () => {
    const summary = assistantResponseSummary(
      message([
        {
          type: "data-agentError",
          id: AGENT_ERROR_PART_ID,
          data: {
            kind: "provider-overloaded",
            phase: "recovered",
            provider: "AnthropicClaudeCode",
            title: "Anthropic is overloaded",
            retryable: true,
          },
        },
        { type: "text", text: "done" },
      ]),
    );

    expect(summary.error).toBeUndefined();
  });
});
