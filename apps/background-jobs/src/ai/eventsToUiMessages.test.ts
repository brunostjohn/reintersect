import type { AgentConversationEventRow } from "#ai/eventsToUiMessages";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "vitest";
import { eventsToUiMessages } from "#ai/eventsToUiMessages";

const emptyEvent = {
  userMessage: null,
  assistantMessage: null,
  systemEvent: null,
} satisfies Omit<AgentConversationEventRow, "id" | "sortPath">;

const userEvent = (id: string, text: string): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  userMessage: {
    id: `user-${id}`,
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  },
});

const assistantEvent = (id: string, text: string): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  assistantMessage: {
    id: `assistant-${id}`,
    message: {
      id: `assistant-${id}`,
      role: "assistant",
      parts: [{ type: "text", text }],
    } satisfies AgentUIMessage,
  },
});

const systemEvent = (id: string, summary: string): AgentConversationEventRow => ({
  ...emptyEvent,
  id,
  sortPath: id,
  systemEvent: { id: `system-${id}`, kind: "subagentFinished", data: { summary } },
});

const textOf = (message: AgentUIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");

describe("eventsToUiMessages", () => {
  it("returns nothing for no events", () => {
    expect(eventsToUiMessages([])).toStrictEqual([]);
  });

  it("preserves alternating turns in order", () => {
    const messages = eventsToUiMessages([
      userEvent("01", "hello"),
      assistantEvent("02", "hi there"),
      userEvent("03", "bye"),
    ]);

    expect(messages.map((message) => message.role)).toStrictEqual(["user", "assistant", "user"]);
    expect(messages.map(textOf)).toStrictEqual(["hello", "hi there", "bye"]);
  });

  it("converts the user document to markdown", () => {
    const event = userEvent("01", "ignored");
    event.userMessage = {
      id: "user-01",
      content: {
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }],
              },
            ],
          },
        ],
      },
    };

    expect(textOf(eventsToUiMessages([event])[0] as AgentUIMessage)).toBe("- one");
  });

  it("passes the stored assistant message through untouched", () => {
    const event = assistantEvent("01", "streamed");

    expect(eventsToUiMessages([event])[0]).toBe(event.assistantMessage?.message);
  });

  it("wraps a system event in an xml-like block addressed to the model", () => {
    const [message] = eventsToUiMessages([systemEvent("01", "Research finished with 3 findings.")]);

    expect(message?.role).toBe("user");
    expect(textOf(message as AgentUIMessage)).toBe(
      '<system-message kind="subagentFinished">\nResearch finished with 3 findings.\n</system-message>',
    );
  });

  it("merges consecutive user messages", () => {
    const messages = eventsToUiMessages([userEvent("01", "first"), userEvent("02", "second")]);

    expect(messages).toHaveLength(1);
    expect(textOf(messages[0] as AgentUIMessage)).toBe("first\n\nsecond");
  });

  it("merges a system event between two user messages into one turn", () => {
    const messages = eventsToUiMessages([
      userEvent("01", "hi"),
      systemEvent("02", "Subagent done."),
      userEvent("03", "and also"),
    ]);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.role).toBe("user");
    expect(textOf(messages[0] as AgentUIMessage)).toBe(
      'hi\n\n<system-message kind="subagentFinished">\nSubagent done.\n</system-message>\n\nand also',
    );
  });

  it("keeps the first event id when merging so ids stay stable", () => {
    const messages = eventsToUiMessages([userEvent("01", "first"), userEvent("02", "second")]);

    expect(messages[0]?.id).toBe("user-01");
  });

  it("never emits two consecutive user messages", () => {
    const messages = eventsToUiMessages([
      userEvent("01", "a"),
      userEvent("02", "b"),
      assistantEvent("03", "reply"),
      systemEvent("04", "done"),
      userEvent("05", "c"),
    ]);

    expect(messages.map((message) => message.role)).toStrictEqual(["user", "assistant", "user"]);
  });

  it("skips events whose payloads are all null", () => {
    expect(eventsToUiMessages([{ ...emptyEvent, id: "01", sortPath: "01" }])).toStrictEqual([]);
  });

  it("skips user messages that render to nothing", () => {
    const event = userEvent("01", "");
    event.userMessage = { id: "user-01", content: { type: "doc", content: [] } };

    expect(
      eventsToUiMessages([event, assistantEvent("02", "reply")]).map((m) => m.role),
    ).toStrictEqual(["assistant"]);
  });
});
