import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationSession } from "./conversationSession.svelte";
import { flushSync } from "svelte";
import { assert, describe, expect, it, vi } from "vitest";
import { AgentTailEvents } from "$lib/components/agents/model";
import { ConversationTail } from "./conversationTail.svelte";

const message = (id: string, role: AgentUIMessage["role"]): AgentUIMessage => ({
  id,
  role,
  parts: [{ type: "text", text: id }],
});

interface MountTailOptions {
  messages: AgentUIMessage[];
  persisted: AgentUIMessage[];
  pending?: AgentUIMessage[];
}

const mountTail = ({ messages, persisted, pending = [] }: MountTailOptions) => {
  const state = $state({ messages, pending, persisted });
  const session = {
    chat: {
      status: "streaming",
      get messages() {
        return state.messages;
      },
    },
    tailEvents: new AgentTailEvents(),
  } as unknown as ConversationSession;
  const holder: { tail?: ConversationTail } = {};
  const cleanup = $effect.root(() => {
    holder.tail = new ConversationTail({
      session: () => session,
      uiMessages: () => state.persisted,
      conversationId: () => "tail-allocation-test",
      ongoingStreamId: () => null,
      pendingMessages: () => state.pending,
    });
  });
  assert(holder.tail);
  return { tail: holder.tail, state, cleanup };
};

describe("conversation tail allocation boundaries", () => {
  it("does not scan the 30 persisted IDs on streaming updates when no pending messages need deduplication", () => {
    const readId = vi.fn((id: string) => id);
    const persisted = Array.from({ length: 30 }, (_, index) => ({
      get id() {
        return readId(`persisted-${index}`);
      },
      role: "user" as const,
      parts: [],
    }));
    const mounted = mountTail({ persisted, messages: [message("live", "assistant")] });

    expect(mounted.tail.tailRows.map((row) => row.localMessage?.id)).toEqual(["live"]);
    mounted.state.messages[0] = {
      ...message("live", "assistant"),
      parts: [{ type: "text", text: "More streamed text" }],
    };
    flushSync();
    expect(mounted.tail.tailRows[0]?.localMessage?.parts).toMatchObject([
      { type: "text", text: "More streamed text" },
    ]);
    expect(readId).not.toHaveBeenCalled();
    mounted.cleanup();
  });

  it("refreshes latest-role selection and pending deduplication when persisted messages are replaced", () => {
    const mounted = mountTail({
      persisted: [message("old-user", "user")],
      messages: [message("live", "assistant")],
      pending: [message("queued", "user")],
    });

    expect(mounted.tail.lastUserMessageId).toBe("queued");
    expect(mounted.tail.lastRenderedMessage?.id).toBe("queued");
    mounted.state.persisted = [message("queued", "user"), message("new-user", "user")];
    flushSync();
    expect(mounted.tail.tailRows.map((row) => row.localMessage?.id)).toEqual(["live"]);
    expect(mounted.tail.lastUserMessageId).toBe("new-user");
    expect(mounted.tail.lastAssistantMessageId).toBe("live");
    expect(mounted.tail.lastRenderedMessage?.id).toBe("live");
    mounted.cleanup();
  });

  it("preserves streamed and pending order while suppressing persisted and streamed pending duplicates", () => {
    const mounted = mountTail({
      persisted: [message("persisted", "user")],
      messages: [message("sent", "user"), message("live", "assistant")],
      pending: [message("persisted", "user"), message("sent", "user"), message("queued", "user")],
    });

    expect(mounted.tail.tailRows.map((row) => row.localMessage?.id)).toEqual([
      "sent",
      "live",
      "queued",
    ]);
    expect(mounted.tail.lastUserMessageId).toBe("queued");
    expect(mounted.tail.lastAssistantMessageId).toBe("live");
    expect(mounted.tail.lastRenderedMessage?.id).toBe("queued");
    mounted.state.pending = [];
    flushSync();
    expect(mounted.tail.tailRows.map((row) => row.localMessage?.id)).toEqual(["sent", "live"]);
    expect(mounted.tail.lastRenderedMessage?.id).toBe("live");
    mounted.cleanup();
  });
});
