import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  let watch: RunStreamWatch | undefined;
  const cleanup = $effect.root(() => {
    watch = useRunStreamWatch({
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
      return watch as RunStreamWatch;
    },
  };
};

afterEach(() => {
  replay.chunks = [];
  replay.reconnects = 0;
});

describe("useRunStreamWatch", () => {
  it("attaches to the live stream and continues the seeded placeholder", async () => {
    replay.chunks = textChunks(ASSISTANT_ID, "Hello from the run");
    const mounted = mount({
      ongoingStreamId: "stream-1",
      seed: assistantPlaceholderMessage(ASSISTANT_ID, 1000) as AgentUIMessage,
    });

    await vi.waitFor(() => {
      expect(textOf(mounted.watch.message)).toBe("Hello from the run");
    });
    expect(mounted.watch.message?.id).toBe(ASSISTANT_ID);
    expect(replay.reconnects).toBe(1);

    mounted.cleanup();
  });

  it("stays detached while nothing is streaming", () => {
    const mounted = mount({ ongoingStreamId: null, seed: undefined });

    expect(mounted.watch.message).toBeUndefined();
    expect(replay.reconnects).toBe(0);

    mounted.cleanup();
  });

  it("drops the watcher once the stream id clears", async () => {
    replay.chunks = textChunks(ASSISTANT_ID, "Working");
    const mounted = mount({ ongoingStreamId: "stream-1", seed: undefined });

    await vi.waitFor(() => {
      expect(textOf(mounted.watch.message)).toBe("Working");
    });

    mounted.harness.ongoingStreamId = null;
    flushSync();

    expect(mounted.watch.message).toBeUndefined();

    mounted.cleanup();
  });
});
