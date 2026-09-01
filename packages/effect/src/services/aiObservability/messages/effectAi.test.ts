import { Response } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  promptToPostHogMessages,
  responseFinish,
  responsePartsToPostHogChoices,
  responseReasoningText,
} from "#services/aiObservability/messages/effectAi";

describe("effect ai message mapping", () => {
  it("maps a raw prompt string to a user message", () => {
    expect(promptToPostHogMessages("hello")).toEqual([
      { role: "user", content: [{ type: "text", text: "hello" }] },
    ]);
  });

  it("maps tool calls and tool results across assistant and tool messages", () => {
    const messages = promptToPostHogMessages([
      { role: "system", content: "be brief" },
      {
        role: "assistant",
        content: [
          { type: "text", text: "calling" },
          { type: "tool-call", id: "call-1", name: "GetCircles", params: { q: 1 } },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            id: "call-1",
            name: "GetCircles",
            isFailure: false,
            result: { circles: [] },
            providerExecuted: false,
          },
        ],
      },
      {
        role: "user",
        content: [
          { type: "text", text: "look" },
          { type: "file", mediaType: "image/png", data: "https://example.com/a.png" },
          { type: "file", mediaType: "application/pdf", fileName: "doc.pdf", data: "AAAA" },
        ],
      },
    ]);

    expect(messages).toEqual([
      { role: "system", content: "be brief" },
      {
        role: "assistant",
        content: [
          { type: "text", text: "calling" },
          { type: "function", id: "call-1", function: { name: "GetCircles", arguments: { q: 1 } } },
        ],
      },
      { role: "tool", tool_call_id: "call-1", name: "GetCircles", content: '{"circles":[]}' },
      {
        role: "user",
        content: [
          { type: "text", text: "look" },
          { type: "image", image: "https://example.com/a.png" },
          { type: "text", text: "[file application/pdf doc.pdf redacted]" },
        ],
      },
    ]);
  });

  it("maps response parts to output choices, reasoning and finish", () => {
    const usage = new Response.Usage({
      inputTokens: 12,
      outputTokens: 4,
      totalTokens: 16,
      reasoningTokens: 2,
      cachedInputTokens: 3,
    });
    const parts = [
      Response.reasoningPart({ text: "think" }),
      Response.textPart({ text: "answer" }),
      Response.toolCallPart({
        id: "call-2",
        name: "Search",
        params: { q: "x" },
        providerExecuted: false,
      }),
      Response.toolResultPart({
        id: "call-2",
        name: "Search",
        isFailure: true,
        result: { reason: "down" },
        encodedResult: { reason: "down" },
        providerExecuted: true,
      }),
      Response.finishPart({ reason: "stop", usage }),
    ];

    expect(responsePartsToPostHogChoices(parts)).toEqual([
      {
        role: "assistant",
        content: [
          { type: "text", text: "answer" },
          { type: "function", id: "call-2", function: { name: "Search", arguments: { q: "x" } } },
        ],
      },
      {
        role: "tool",
        tool_call_id: "call-2",
        name: "Search",
        content: '{"error":{"reason":"down"}}',
      },
    ]);
    expect(responseReasoningText(parts)).toBe("think");
    expect(Option.map(responseFinish(parts), (finish) => finish.reason)).toEqual(
      Option.some("stop"),
    );
    expect(responseReasoningText([Response.textPart({ text: "x" })])).toBeUndefined();
  });
});
