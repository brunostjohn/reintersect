import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it, vi } from "vitest";
import {
  isMoreAdvanced,
  selectStreamTailMessage,
} from "$lib/components/agents/model/messageProgress";

const assistant = (...states: string[]) =>
  ({
    id: "message-1",
    role: "assistant",
    parts: states.map((state, index) => ({
      type: "tool-createConnection",
      toolCallId: `call-${index}`,
      state,
    })),
  }) as unknown as AgentUIMessage;

const withLeadingStep = (message: AgentUIMessage) =>
  ({
    ...message,
    parts: [{ type: "step-start", startedAt: 1000 }, ...message.parts],
  }) as unknown as AgentUIMessage;

const textAssistant = (id: string, ...texts: string[]) =>
  ({
    id,
    role: "assistant",
    parts: texts.map((text) => ({ type: "text", text })),
  }) as unknown as AgentUIMessage;

describe("isMoreAdvanced", () => {
  it("does not traverse a message when comparing it with the same publication", () => {
    const readParts = vi.fn(() => assistant("input-available").parts);
    const message = Object.defineProperty(assistant(), "parts", { get: readParts });

    expect(isMoreAdvanced(message, message)).toBe(false);
    expect(readParts).not.toHaveBeenCalled();
  });

  it("prefers the copy that carries more parts", () => {
    expect(
      isMoreAdvanced(assistant("input-available", "input-available"), assistant("input-available")),
    ).toBe(true);
    expect(
      isMoreAdvanced(assistant("input-available"), assistant("input-available", "input-available")),
    ).toBe(false);
  });

  it("breaks a length tie on resolved tool calls", () => {
    expect(isMoreAdvanced(assistant("output-available"), assistant("input-available"))).toBe(true);
    expect(isMoreAdvanced(assistant("input-available"), assistant("output-available"))).toBe(false);
  });

  it("prefers neither copy when both have advanced equally", () => {
    expect(isMoreAdvanced(assistant("output-available"), assistant("output-available"))).toBe(
      false,
    );
  });

  it("prefers the copy that settled a tool call the other still shows as pending", () => {
    const answered = assistant("output-available");
    const askerCopy = withLeadingStep(assistant("input-available"));

    expect(isMoreAdvanced(answered, askerCopy)).toBe(true);
    expect(isMoreAdvanced(askerCopy, answered)).toBe(false);
  });

  it("prefers the copy that failed a tool call the other still shows as pending", () => {
    const failed = assistant("output-error");
    const askerCopy = withLeadingStep(assistant("input-available"));

    expect(isMoreAdvanced(failed, askerCopy)).toBe(true);
    expect(isMoreAdvanced(askerCopy, failed)).toBe(false);
  });
});

describe("selectStreamTailMessage", () => {
  it("uses an identical live and cached publication without scanning its parts", () => {
    const readParts = vi.fn(() => textAssistant("message-1", "x".repeat(1_048_576)).parts);
    const message = Object.defineProperty(textAssistant("message-1"), "parts", { get: readParts });

    expect(selectStreamTailMessage({ live: message, cached: message })).toBe(message);
    expect(readParts).not.toHaveBeenCalled();
  });

  it("falls back to the defined side", () => {
    const cached = textAssistant("message-1", "hello");

    expect(selectStreamTailMessage({ live: undefined, cached })).toBe(cached);
    expect(selectStreamTailMessage({ live: cached, cached: undefined })).toBe(cached);
    expect(selectStreamTailMessage({ live: undefined, cached: undefined })).toBeUndefined();
  });

  it("prefers live when the ids differ", () => {
    const live = textAssistant("message-2");
    const cached = textAssistant("message-1", "hello there");

    expect(selectStreamTailMessage({ live, cached })).toBe(live);
  });

  it("prefers the cached copy while it carries more parts", () => {
    const live = textAssistant("message-1", "hello");
    const cached = textAssistant("message-1", "hello", "world");

    expect(selectStreamTailMessage({ live, cached })).toBe(cached);
  });

  it("breaks a part-count tie on resolved tool calls", () => {
    const live = assistant("input-available");
    const cached = { ...assistant("output-available"), id: "message-1" } as AgentUIMessage;

    expect(selectStreamTailMessage({ live, cached })).toBe(cached);
  });

  it("prefers the cached copy while its text runs ahead", () => {
    const live = textAssistant("message-1", "hel");
    const cached = textAssistant("message-1", "hello wor");

    expect(selectStreamTailMessage({ live, cached })).toBe(cached);
  });

  it("hands over to live on a tie", () => {
    const live = textAssistant("message-1", "hello");
    const cached = textAssistant("message-1", "hello");

    expect(selectStreamTailMessage({ live, cached })).toBe(live);
  });

  it("hands over to live once it has caught up past the cache", () => {
    const live = textAssistant("message-1", "hello world");
    const cached = textAssistant("message-1", "hello");

    expect(selectStreamTailMessage({ live, cached })).toBe(live);
  });
});
