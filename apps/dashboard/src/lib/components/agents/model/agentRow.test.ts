import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEventRow } from "$lib/components/agents/model/agentRow";
import { describe, expect, it } from "vitest";
import { chatOverridesByMessageId, toAgentRow } from "$lib/components/agents/model/agentRow";

const streamingAssistant = (id: string) =>
  ({
    id,
    role: "assistant",
    parts: [{ type: "text", state: "streaming", text: "partial" }],
  }) as unknown as AgentUIMessage;

const localUser = (id: string) =>
  ({
    id,
    role: "user",
    parts: [{ type: "data-userContent", data: { type: "doc" } }],
  }) as unknown as AgentUIMessage;

const assistantEvent = (messageId: string): AgentEventRow => ({
  id: "event-1",
  sortPath: "01",
  assistantMessage: {
    id: messageId,
    message: streamingAssistant(messageId),
    createdAt: 1000,
    feedback: [{ id: "feedback-1", rating: "Up", reason: null }],
  },
});

const userEvent = (messageId: string): AgentEventRow => ({
  id: "event-2",
  sortPath: "02",
  userMessage: { id: messageId, content: { type: "doc" }, createdAt: 2000 },
});

describe("chatOverridesByMessageId", () => {
  it("collects local messages by id in order and ignores zero-backed events", () => {
    const user = localUser("user-1");
    const assistant = streamingAssistant("assistant-1");
    const overrides = chatOverridesByMessageId([
      assistantEvent("assistant-9"),
      { id: "tail-1", sortPath: "03", localMessage: user },
      { id: "tail-2", sortPath: "04", localMessage: assistant },
    ]);

    expect([...overrides.entries()]).toEqual([
      ["user-1", user],
      ["assistant-1", assistant],
    ]);
  });
});

describe("toAgentRow", () => {
  it("renders an overridden assistant event from chat while keeping zero meta", () => {
    const override = streamingAssistant("assistant-1");
    const row = toAgentRow(assistantEvent("assistant-1"), new Map([["assistant-1", override]]));

    expect(row).toEqual({
      messageId: "assistant-1",
      message: override,
      source: "chat",
      meta: {
        createdAt: 1000,
        eventId: "event-1",
        feedback: { id: "feedback-1", rating: "Up", reason: null },
        sortPath: "01",
      },
    });
  });

  it("settles streaming parts on an assistant event without an override", () => {
    const row = toAgentRow(assistantEvent("assistant-1"));

    expect(row?.source).toBe("zero");
    expect(row?.message.parts).toEqual([{ type: "text", state: "done", text: "partial" }]);
  });

  it("renders an overridden user event from chat", () => {
    const override = localUser("user-1");
    const row = toAgentRow(userEvent("user-1"), new Map([["user-1", override]]));

    expect(row?.source).toBe("chat");
    expect(row?.message).toBe(override);
    expect(row?.meta).toEqual({ createdAt: 2000, eventId: "event-2", sortPath: "02" });
  });

  it("keeps local tail events untouched by overrides", () => {
    const local = streamingAssistant("assistant-1");
    const impostor = streamingAssistant("assistant-1");
    const row = toAgentRow(
      { id: "tail-1", sortPath: "03", localMessage: local },
      new Map([["assistant-1", impostor]]),
    );

    expect(row).toEqual({ messageId: "assistant-1", message: local, source: "chat" });
  });
});
