import type { ConversationEventRow } from "$lib/components/agents/model/eventsToChatMessages";
import { describe, expect, it } from "vitest";
import {
  kickoffStartedWith,
  toExecuteKickoffRow,
} from "$lib/components/agents/model/executeKickoffRow";

const NOTE = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Open a draft PR." }] }],
};

const MODEL = {
  conversationType: "claudeCode",
  modelProvider: "AnthropicClaudeCode",
  modelId: "claude-opus-5-5",
  reasoningEffort: "high",
};

const kickoffEvent = (
  data: Record<string, unknown>,
  actor: Partial<NonNullable<ConversationEventRow["systemEvent"]>> = {},
): ConversationEventRow => ({
  id: "execute-event",
  sortPath: "00",
  systemEvent: {
    id: "execute-system",
    kind: "execute",
    actorId: "member-bruno",
    actor: { id: "member-bruno", user: { firstName: "Bruno", lastName: "St John", image: null } },
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    data: { kind: "execute", postId: "post-1", ...data },
    ...actor,
  },
});

describe("toExecuteKickoffRow", () => {
  it("reads who started a run, the model it started with and their note", () => {
    expect(toExecuteKickoffRow(kickoffEvent({ note: NOTE, model: MODEL }))).toStrictEqual({
      eventId: "execute-event",
      postId: "post-1",
      startedAt: 1_700_000_000_000,
      requester: {
        memberId: "member-bruno",
        firstName: "Bruno",
        lastName: "St John",
        image: null,
      },
      source: { kind: "conversation" },
      model: MODEL,
      note: NOTE,
    });
  });

  it("names the reply or the call moment a run started from", () => {
    expect(toExecuteKickoffRow(kickoffEvent({ focusReplyId: "reply-1" }))?.source).toStrictEqual({
      kind: "reply",
      replyId: "reply-1",
    });
    expect(
      toExecuteKickoffRow(
        kickoffEvent({
          call: { callId: "call-1", echoId: "echo-1", fromMs: 64_000, toMs: 124_000 },
        }),
      )?.source,
    ).toStrictEqual({ kind: "call", callId: "call-1", fromMs: 64_000, toMs: 124_000 });
  });

  it("leaves the model and note empty for a run started before they were recorded", () => {
    const row = toExecuteKickoffRow(kickoffEvent({}));

    expect(row?.model).toBeNull();
    expect(row?.note).toBeNull();
  });

  it("has no requester once the member who started it is gone", () => {
    expect(
      toExecuteKickoffRow(kickoffEvent({}, { actorId: null, actor: null }))?.requester,
    ).toBeNull();
  });

  it("ignores other system events and unreadable briefs", () => {
    expect(
      toExecuteKickoffRow({
        id: "compaction",
        sortPath: "01",
        systemEvent: {
          id: "s",
          kind: "compaction",
          actorId: null,
          createdAt: 1,
          updatedAt: 1,
          data: { status: "pending" },
        },
      }),
    ).toBeNull();
    expect(toExecuteKickoffRow(kickoffEvent({ postId: 7 }))).toBeNull();
  });
});

describe("kickoffStartedWith", () => {
  const firstReply = {
    id: "assistant-1",
    message: null,
    createdAt: 1,
    modelProvider: "AnthropicClaudeCode",
    modelId: "claude-fable-5-1",
    reasoningEffort: "medium",
  };

  it("prefers the model recorded when the run started", () => {
    const kickoff = toExecuteKickoffRow(kickoffEvent({ model: MODEL }));

    expect(
      kickoff && kickoffStartedWith({ kickoff, conversationType: "codex", firstReply }),
    ).toStrictEqual(MODEL);
  });

  it("reads an older run's model from its first reply, which never changes", () => {
    const kickoff = toExecuteKickoffRow(kickoffEvent({}));

    expect(
      kickoff && kickoffStartedWith({ kickoff, conversationType: "claudeCode", firstReply }),
    ).toStrictEqual({
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-fable-5-1",
      reasoningEffort: "medium",
    });
  });

  it("shows no model for an older run whose first reply has none", () => {
    const kickoff = toExecuteKickoffRow(kickoffEvent({}));

    expect(
      kickoff &&
        kickoffStartedWith({ kickoff, conversationType: "claudeCode", firstReply: undefined }),
    ).toBeNull();
  });
});
