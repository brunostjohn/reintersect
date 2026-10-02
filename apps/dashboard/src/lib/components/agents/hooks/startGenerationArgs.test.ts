import { decodeUlidTime } from "@reintersect/database/ulid";
import { describe, expect, it, vi } from "vitest";
import { buildStartGenerationArgs } from "./startGenerationArgs";

const mocks = vi.hoisted(() => ({ reveal: vi.fn(() => 5000) }));

vi.mock("$lib/components/agents/model", () => ({ markSendReveal: mocks.reveal }));

const content = { type: "doc", content: [] };
const model = { modelId: "gpt-5", provider: "OpenAICodex" as const, reasoningEffort: undefined };

describe("buildStartGenerationArgs", () => {
  it("builds start args and a sending receipt for a new message", () => {
    const { start, receipt } = buildStartGenerationArgs({
      conversationId: "conversation-1",
      conversationType: "claudeCode",
      content,
      model,
      attachmentIds: ["file-1"],
      now: 1000,
      posthogSessionId: "session-1",
    });

    expect(mocks.reveal).toHaveBeenCalledExactlyOnceWith({
      userMessageId: start.userMessage.id,
      assistantMessageId: start.assistantMessageId,
    });
    expect(start).toMatchObject({
      conversationId: "conversation-1",
      conversationType: "claudeCode",
      startedAt: 5000,
      modelProvider: "OpenAICodex",
      modelId: "gpt-5",
      posthogSessionId: "session-1",
      userMessage: { content },
      attachmentIds: ["file-1"],
    });
    expect(decodeUlidTime(start.eventId)).toBe(1000);
    expect(decodeUlidTime(start.assistantEventId)).toBe(1001);
    expect(new Set([start.streamId, start.participantId, start.queueRowId]).size).toBe(3);
    expect(receipt).toStrictEqual({
      id: start.userMessage.id,
      conversationId: "conversation-1",
      conversationType: "claudeCode",
      message: {
        id: start.userMessage.id,
        role: "user",
        parts: [{ type: "data-userContent", data: content }],
      },
      mutation: { kind: "start", args: start },
      status: "sending",
      startedAt: 5000,
    });
  });

  it("keeps a caller-provided message id", () => {
    const { receipt, start } = buildStartGenerationArgs({
      conversationId: "conversation-1",
      conversationType: "reintersect",
      content,
      model,
      attachmentIds: [],
      now: 1000,
      posthogSessionId: undefined,
      messageId: "message-1",
    });

    expect(receipt.id).toBe("message-1");
    expect(start.userMessage.id).toBe("message-1");
    expect(start.attachmentIds).toStrictEqual([]);
    expect(start.conversationType).toBe("reintersect");
    expect(receipt.conversationType).toBe("reintersect");
  });
});
