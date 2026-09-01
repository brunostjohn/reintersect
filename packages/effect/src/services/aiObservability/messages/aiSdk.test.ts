import type { ContentPart, ToolSet } from "ai";
import { describe, expect, it } from "@effect/vitest";
import {
  contentPartsReasoningText,
  contentPartsToPostHogChoices,
  instructionsToPostHog,
  modelMessagesToPostHog,
  toolResultOutputToText,
} from "#services/aiObservability/messages/aiSdk";

describe("ai sdk message mapping", () => {
  it("maps instructions and messages including tool calls and results", () => {
    const messages = modelMessagesToPostHog({
      instructions: "be brief",
      messages: [
        { role: "user", content: "hi" },
        {
          role: "assistant",
          content: [
            { type: "text", text: "calling" },
            { type: "reasoning", text: "hidden" },
            { type: "tool-call", toolCallId: "call-1", toolName: "GetCircles", input: { q: 1 } },
          ],
        },
        {
          role: "tool",
          content: [
            {
              type: "tool-result",
              toolCallId: "call-1",
              toolName: "GetCircles",
              output: { type: "json", value: { circles: [] } },
            },
          ],
        },
        {
          role: "user",
          content: [
            { type: "text", text: "see" },
            { type: "image", image: "data:image/png;base64,AAAA", mediaType: "image/png" },
            { type: "image", image: new URL("https://example.com/a.png") },
          ],
        },
      ],
    });

    expect(messages).toEqual([
      { role: "system", content: "be brief" },
      { role: "user", content: "hi" },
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
          { type: "text", text: "see" },
          { type: "text", text: "[file image/png redacted]" },
          { type: "image", image: "https://example.com/a.png" },
        ],
      },
    ]);
    expect(JSON.stringify(messages)).not.toContain("base64,");
  });

  it("normalises system instructions given as messages", () => {
    expect(
      instructionsToPostHog([
        { role: "system", content: "one" },
        { role: "system", content: "two" },
      ]),
    ).toEqual([
      { role: "system", content: "one" },
      { role: "system", content: "two" },
    ]);
    expect(instructionsToPostHog(undefined)).toEqual([]);
  });

  it("renders every tool result output variant as text", () => {
    expect(toolResultOutputToText({ type: "text", value: "plain" })).toBe("plain");
    expect(toolResultOutputToText({ type: "json", value: { a: 1 } })).toBe('{"a":1}');
    expect(toolResultOutputToText({ type: "error-text", value: "bad" })).toBe("bad");
    expect(toolResultOutputToText({ type: "error-json", value: { code: 7 } })).toBe(
      '{"error":{"code":7}}',
    );
    expect(toolResultOutputToText({ type: "execution-denied", reason: "nope" })).toBe(
      "[execution denied: nope]",
    );
    expect(
      toolResultOutputToText({
        type: "content",
        value: [
          { type: "text", text: "line" },
          { type: "file", mediaType: "image/png", data: { type: "data", data: "AAAA" } },
        ],
      }),
    ).toBe("line\n[file image/png redacted]");
  });

  it("maps generated content parts to output choices", () => {
    const content = [
      { type: "reasoning", text: "why" },
      { type: "text", text: "answer" },
      { type: "tool-call", toolCallId: "call-2", toolName: "Search", input: { q: "x" } },
      { type: "tool-error", toolCallId: "call-3", toolName: "Search", input: {}, error: "boom" },
    ] as unknown as ReadonlyArray<ContentPart<ToolSet>>;

    expect(contentPartsToPostHogChoices(content)).toEqual([
      {
        role: "assistant",
        content: [
          { type: "text", text: "answer" },
          { type: "function", id: "call-2", function: { name: "Search", arguments: { q: "x" } } },
        ],
      },
      { role: "tool", tool_call_id: "call-3", name: "Search", content: "boom" },
    ]);
    expect(contentPartsReasoningText(content)).toBe("why");
  });
});
