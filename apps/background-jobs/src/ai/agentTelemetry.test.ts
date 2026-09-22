import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { agentTurnTraceInit, agentTurnTrigger } from "./agentTelemetry";

describe("agentTurnTrigger", () => {
  it.each([
    ["a plain user turn", {}, "user"],
    [
      "a client tool result",
      { clientToolResult: { toolName: "multiChoice" } },
      "client_tool_result",
    ],
    ["a queued message drain", { queuedMessageId: "queued-1" }, "queued_message"],
    ["a task continuation", { continuationTaskIds: ["task-1"] }, "coding_continuation"],
    [
      "a continuation over a queued message",
      { continuationTaskIds: ["task-1", "task-2"], queuedMessageId: "queued-1" },
      "coding_continuation",
    ],
  ])("classifies %s", (_label, source, expected) => {
    expect(agentTurnTrigger(source)).toBe(expected);
  });
});

describe("agentTurnTraceInit", () => {
  it("stamps the trigger and its source ids on the turn trace", () => {
    const init = agentTurnTraceInit({
      streamId: "stream-1",
      chatId: "chat-1",
      purpose: "chat",
      assistantMessageId: "assistant-1",
      userData: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
      modelProvider: ModelProvider.OpenAICodex,
      modelId: "gpt-5",
      reasoningEffort: undefined,
      promptRef: { name: "reintersect-agent", version: 4 },
      replaySessionId: undefined,
      enabled: true,
      startedAt: undefined,
      input: { user_message: "hi" },
      trigger: "queued_message",
      queuedMessageId: "queued-1",
      continuationTaskIds: undefined,
    });

    expect(init.traceId).toBe("stream-1");
    expect(init.properties).toMatchObject({
      conversation_id: "chat-1",
      turn_trigger: "queued_message",
      queued_message_id: "queued-1",
      prompt_version: 4,
    });
  });
});
