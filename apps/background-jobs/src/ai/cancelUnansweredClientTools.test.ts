import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { cancelUnansweredClientTools } from "./cancelUnansweredClientTools";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const part = (fields: Record<string, unknown>) => fields as unknown as AgentUIMessagePart;

const connectionCall = (state: string) =>
  part({
    type: "tool-createConnection",
    toolCallId: "connect-1",
    state,
    input: { toolkitSlug: "gmail", purpose: "read the issues assigned to you" },
    ...(state === "output-available" && {
      output: { toolkitSlug: "gmail", outcome: "connected" },
    }),
  });

const multiChoiceCall = (state: string) =>
  part({
    type: "tool-multiChoice",
    toolCallId: "ask-1",
    state,
    input: {
      questions: [
        { title: "Which inbox?", replies: [{ reply: "Personal" }, { reply: "Work" }] },
        { title: "How far back?", replies: [{ reply: "A week" }, { reply: "A month" }] },
      ],
    },
  });

const assistant = (parts: AgentUIMessagePart[], id = "message-1") =>
  ({ id, role: "assistant", parts }) as AgentUIMessage;

describe("cancelUnansweredClientTools", () => {
  it("treats an unanswered connection request as declined", () => {
    const { messages, cancelled } = cancelUnansweredClientTools([
      assistant([connectionCall("input-available")]),
    ]);

    expect(messages[0]?.parts[0]).toMatchObject({
      state: "output-available",
      output: { toolkitSlug: "gmail", outcome: "cancelled" },
    });
    expect(cancelled).toEqual(messages);
  });

  it("skips every question of an unanswered prompt", () => {
    const { messages } = cancelUnansweredClientTools([
      assistant([multiChoiceCall("input-available")]),
    ]);

    expect(messages[0]?.parts[0]).toMatchObject({
      state: "output-available",
      output: {
        answers: [
          { question: "Which inbox?", selected: "skipped" },
          { question: "How far back?", selected: "skipped" },
        ],
      },
    });
  });

  it("leaves answered calls, streaming inputs and server tools untouched", () => {
    const original = [
      assistant([connectionCall("output-available")], "answered"),
      assistant([connectionCall("input-streaming")], "streaming"),
      assistant(
        [part({ type: "tool-COMPOSIO_SEARCH_TOOLS", toolCallId: "s-1", state: "input-available" })],
        "server-tool",
      ),
    ];

    const { messages, cancelled } = cancelUnansweredClientTools(original);

    expect(messages).toEqual(original);
    expect(cancelled).toEqual([]);
  });

  it("reports only the messages it rewrote", () => {
    const untouched = assistant([connectionCall("output-available")], "answered");

    const { cancelled } = cancelUnansweredClientTools([
      untouched,
      assistant([connectionCall("input-available")], "pending"),
    ]);

    expect(cancelled.map(({ id }) => id)).toEqual(["pending"]);
  });
});
