import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamTailCache } from "$lib/components/agents/stream";
import { type RunStreamWatch, useRunStreamWatch } from "./runStreamWatcher.svelte";

const replay = vi.hoisted(() => ({ chunks: [] as unknown[], reconnects: 0 }));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("$lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/utils")>()),
  dev: false,
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();

  class ReplayTransport {
    sendMessages() {
      return Promise.reject(new Error("unexpected send"));
    }

    reconnectToStream() {
      replay.reconnects += 1;

      return Promise.resolve(
        new ReadableStream({
          start(controller) {
            for (const chunk of replay.chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
      );
    }
  }

  return { ...actual, DefaultChatTransport: ReplayTransport };
});

const ASSISTANT_ID = "assistant-1";

const textChunks = (messageId: string, text: string) => [
  { type: "start", messageId },
  { type: "start-step" },
  { type: "text-start", id: "fixturetext" },
  { type: "text-delta", id: "fixturetext", delta: text },
  { type: "text-end", id: "fixturetext" },
  { type: "finish-step" },
  { type: "finish" },
];

const textOf = (message: AgentUIMessage | undefined) =>
  message?.parts.map((part) => (part.type === "text" ? part.text : "")).join("") ?? "";

interface Harness {
  ongoingStreamId: string | null;
  seed: AgentUIMessage | undefined;
}

const mount = (initial: Harness) => {
  const harness = $state(initial);
  const holder = $state.raw<{ watch?: RunStreamWatch }>({});
  const cleanup = $effect.root(() => {
    holder.watch = useRunStreamWatch({
      conversationId: () => "conversation-1",
      ongoingStreamId: () => harness.ongoingStreamId,
      seed: () => harness.seed,
    });
  });

  flushSync();

  return {
    harness,
    cleanup,
    get watch() {
      return holder.watch as RunStreamWatch;
    },
  };
};

const cachedAssistant = (text: string) =>
  ({
    id: ASSISTANT_ID,
    role: "assistant",
    parts: [{ type: "step-start" }, { type: "text", text }],
  }) as unknown as AgentUIMessage;

afterEach(() => {
  replay.chunks = [];
  replay.reconnects = 0;
  streamTailCache.drop("conversation-1");
});

describe("useRunStreamWatch", () => {
  it("attaches to the live stream and replays the whole turn over the seeded message", async () => {
    replay.chunks = textChunks(ASSISTANT_ID, "Hello from the run");
    const mounted = mount({
      ongoingStreamId: "stream-1",
      seed: assistantPlaceholderMessage(ASSISTANT_ID, 1000) as AgentUIMessage,
    });

    await vi.waitFor(() => {
      expect(textOf(mounted.watch.message)).toBe("Hello from the run");
    });
    expect(mounted.watch.chat?.messages.map(({ id }) => id)).toStrictEqual([ASSISTANT_ID]);
    expect(mounted.watch.message?.parts.map(({ type }) => type)).toStrictEqual([
      "step-start",
      "text",
    ]);
    expect(replay.reconnects).toBe(1);

    mounted.cleanup();
  });

  it("stays detached while nothing is streaming", () => {
    const mounted = mount({ ongoingStreamId: null, seed: undefined });

    expect(mounted.watch.message).toBeUndefined();
    expect(replay.reconnects).toBe(0);

    mounted.cleanup();
  });

  it("drops the watcher and the cached tail once the stream id clears", async () => {
    replay.chunks = textChunks(ASSISTANT_ID, "Working");
    const mounted = mount({ ongoingStreamId: "stream-1", seed: undefined });

    await vi.waitFor(() => {
      expect(textOf(mounted.watch.message)).toBe("Working");
    });

    mounted.harness.ongoingStreamId = null;
    flushSync();

    expect(mounted.watch.message).toBeUndefined();
    expect(streamTailCache.read("conversation-1", "stream-1")).toBeUndefined();

    mounted.cleanup();
  });

  it("prefers a more advanced cached tail while the live chat is behind", async () => {
    streamTailCache.write({
      conversationId: "conversation-1",
      streamId: "stream-1",
      message: cachedAssistant("Hello from the cache, way ahead"),
    });
    replay.chunks = textChunks(ASSISTANT_ID, "Hi");
    const mounted = mount({ ongoingStreamId: "stream-1", seed: undefined });

    expect(textOf(mounted.watch.message)).toBe("Hello from the cache, way ahead");

    await vi.waitFor(() => {
      expect(replay.reconnects).toBe(1);
    });
    expect(textOf(mounted.watch.message)).toBe("Hello from the cache, way ahead");

    mounted.cleanup();
  });

  it("hands the tail back to the live chat once it catches up", async () => {
    streamTailCache.write({
      conversationId: "conversation-1",
      streamId: "stream-1",
      message: cachedAssistant("Hi"),
    });
    replay.chunks = textChunks(ASSISTANT_ID, "Hello from the run, past the cache");
    const mounted = mount({ ongoingStreamId: "stream-1", seed: undefined });

    await vi.waitFor(() => {
      expect(textOf(mounted.watch.message)).toBe("Hello from the run, past the cache");
    });

    mounted.cleanup();
  });
});
