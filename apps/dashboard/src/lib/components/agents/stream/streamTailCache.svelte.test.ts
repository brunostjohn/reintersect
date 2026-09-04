import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatStatus } from "ai";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import {
  STREAM_TAIL_CACHE_LIMIT,
  streamTailCache,
  useStreamTailRecorder,
} from "./streamTailCache.svelte";

const textAssistant = (id: string, text: string) =>
  ({ id, role: "assistant", parts: [{ type: "text", text }] }) as unknown as AgentUIMessage;

const usedConversationIds = new Set<string>();

const write = (conversationId: string, streamId: string, message: AgentUIMessage) => {
  usedConversationIds.add(conversationId);
  streamTailCache.write({ conversationId, streamId, message });
};

const textOf = (message: AgentUIMessage | undefined) =>
  message?.parts.map((part) => ("text" in part ? part.text : "")).join("");

afterEach(() => {
  for (const conversationId of usedConversationIds) streamTailCache.drop(conversationId);
  usedConversationIds.clear();
});

describe("streamTailCache", () => {
  it("reads back only a matching live stream", () => {
    const message = textAssistant("a1", "hello");
    write("convo-1", "stream-1", message);

    expect(streamTailCache.read("convo-1", "stream-1")).toEqual(message);
    expect(streamTailCache.read("convo-1", "stream-2")).toBeUndefined();
    expect(streamTailCache.read("convo-1", null)).toBeUndefined();
    expect(streamTailCache.read(undefined, "stream-1")).toBeUndefined();
  });

  it("never regresses within a stream and always accepts progress", () => {
    write("convo-1", "stream-1", textAssistant("a1", "hello world"));
    write("convo-1", "stream-1", textAssistant("a1", "hel"));
    expect(textOf(streamTailCache.read("convo-1", "stream-1"))).toBe("hello world");

    write("convo-1", "stream-1", textAssistant("a1", "hello world, again"));
    expect(textOf(streamTailCache.read("convo-1", "stream-1"))).toBe("hello world, again");
  });

  it("replaces the entry when a new stream begins", () => {
    write("convo-1", "stream-1", textAssistant("a1", "hello world"));
    write("convo-1", "stream-2", textAssistant("a2", "hi"));

    expect(streamTailCache.read("convo-1", "stream-1")).toBeUndefined();
    expect(textOf(streamTailCache.read("convo-1", "stream-2"))).toBe("hi");
  });

  it("drops an entry", () => {
    write("convo-1", "stream-1", textAssistant("a1", "hello"));
    streamTailCache.drop("convo-1");

    expect(streamTailCache.read("convo-1", "stream-1")).toBeUndefined();
  });

  it("evicts the least recently written entry past the cap", () => {
    for (const index of Array.from({ length: STREAM_TAIL_CACHE_LIMIT + 1 }, (_, at) => at)) {
      write(`convo-${index}`, "stream-1", textAssistant("a1", "hello"));
    }

    expect(streamTailCache.read("convo-0", "stream-1")).toBeUndefined();
    expect(streamTailCache.read(`convo-${STREAM_TAIL_CACHE_LIMIT}`, "stream-1")).toBeDefined();
  });

  it("refreshes recency on rewrite", () => {
    for (const index of Array.from({ length: STREAM_TAIL_CACHE_LIMIT }, (_, at) => at)) {
      write(`convo-${index}`, "stream-1", textAssistant("a1", "hello"));
    }

    write("convo-0", "stream-1", textAssistant("a1", "hello"));
    write("convo-extra", "stream-1", textAssistant("a1", "hello"));

    expect(streamTailCache.read("convo-0", "stream-1")).toBeDefined();
    expect(streamTailCache.read("convo-1", "stream-1")).toBeUndefined();
  });
});

interface RecorderHarness {
  conversationId: string | undefined;
  streamId: string | null | undefined;
  chat: { status: ChatStatus; messages: AgentUIMessage[] } | undefined;
}

const mountRecorder = (initial: RecorderHarness) => {
  if (initial.conversationId !== undefined) usedConversationIds.add(initial.conversationId);

  const harness = $state(initial);
  const cleanup = $effect.root(() => {
    useStreamTailRecorder(() => ({
      conversationId: harness.conversationId,
      streamId: harness.streamId,
      chat: harness.chat,
    }));
  });

  flushSync();

  return { harness, cleanup };
};

describe("useStreamTailRecorder", () => {
  it("records the streaming assistant tail as it grows", () => {
    const mounted = mountRecorder({
      conversationId: "convo-r1",
      streamId: "stream-1",
      chat: { status: "streaming", messages: [textAssistant("a1", "hel")] },
    });

    expect(textOf(streamTailCache.read("convo-r1", "stream-1"))).toBe("hel");

    const part = mounted.harness.chat?.messages[0]?.parts[0];
    if (part !== undefined && "text" in part) part.text = "hello world";
    flushSync();

    expect(textOf(streamTailCache.read("convo-r1", "stream-1"))).toBe("hello world");

    mounted.cleanup();
  });

  it("drops the entry once the stream settles", () => {
    const mounted = mountRecorder({
      conversationId: "convo-r2",
      streamId: "stream-1",
      chat: { status: "streaming", messages: [textAssistant("a1", "hello")] },
    });

    mounted.harness.streamId = null;
    flushSync();

    expect(streamTailCache.read("convo-r2", "stream-1")).toBeUndefined();

    mounted.cleanup();
  });

  it("leaves the entry alone while the stream state is unknown", () => {
    write("convo-r5", "stream-1", textAssistant("a1", "hello"));
    const mounted = mountRecorder({
      conversationId: "convo-r5",
      streamId: undefined,
      chat: undefined,
    });

    expect(textOf(streamTailCache.read("convo-r5", "stream-1"))).toBe("hello");

    mounted.cleanup();
  });

  it("stays inert while the chat is not streaming", () => {
    const mounted = mountRecorder({
      conversationId: "convo-r3",
      streamId: "stream-1",
      chat: { status: "ready", messages: [textAssistant("a1", "hello")] },
    });

    expect(streamTailCache.read("convo-r3", "stream-1")).toBeUndefined();

    mounted.cleanup();
  });

  it("stays inert while the tail is not an assistant message", () => {
    const user = { id: "u1", role: "user", parts: [] } as unknown as AgentUIMessage;
    const mounted = mountRecorder({
      conversationId: "convo-r4",
      streamId: "stream-1",
      chat: { status: "streaming", messages: [user] },
    });

    expect(streamTailCache.read("convo-r4", "stream-1")).toBeUndefined();

    mounted.cleanup();
  });
});
