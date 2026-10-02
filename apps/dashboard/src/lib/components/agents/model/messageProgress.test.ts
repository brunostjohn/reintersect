import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it, vi } from "vitest";
import { selectStreamTailMessage } from "$lib/components/agents/model/messageProgress";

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

const textAssistant = (id: string, ...texts: string[]) =>
  ({
    id,
    role: "assistant",
    parts: texts.map((text) => ({ type: "text", text })),
  }) as unknown as AgentUIMessage;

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
