import type { ConversationType } from "@reintersect/database/browser";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useConversationQueue } from "./useConversationQueue.svelte";

interface QueuedRow {
  readonly id: string;
  readonly kind: "Queued" | "Compact";
}

const mocks = vi.hoisted(() => ({
  rows: [] as QueuedRow[],
  queryError: undefined as unknown,
  refetch: vi.fn(),
  mutate: vi.fn<(mutator: string, args: Record<string, unknown>) => void>(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      removeQueuedMessage: "removeQueuedMessage",
      reorderQueuedMessage: "reorderQueuedMessage",
      sendQueuedMessageNow: "sendQueuedMessageNow",
      compactConversation: "compactConversation",
      resumeQueue: "resumeQueue",
    },
  },
  getAgentConversationOpenQueries: (args: { conversationId: string }) => ({ queuedMessages: args }),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZeroQuery: () => ({
    get current() {
      return mocks.rows;
    },
    get error() {
      return mocks.queryError;
    },
    refetch: mocks.refetch,
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => { mutator: string }) => ({
    mutate: (args: Record<string, unknown>) => mocks.mutate(options().mutator, args),
    isPendingFor: () => false,
  }),
}));

vi.mock("$lib/components/agents/model", () => ({ markSendReveal: () => 1000 }));
vi.mock("@reintersect/effect/schema", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/effect/schema")>();

  return {
    ...actual,
    AGENT_CAPABILITIES: {
      ...actual.AGENT_CAPABILITIES,
      codex: { ...actual.AGENT_CAPABILITIES.codex, steer: false },
    },
  };
});
vi.mock("svelte-sonner", () => ({ toast: { info: vi.fn() } }));

const IDLE_GENERATION = { isGenerating: false, isPending: false, isStopping: false };
const ACTIVE_GENERATION = { isGenerating: true, isPending: false, isStopping: false };

interface CreateQueueOptions {
  readonly conversationType?: ConversationType;
  readonly generation?: typeof IDLE_GENERATION;
}

const createQueue = (
  conversationId: string | undefined,
  { conversationType = "reintersect", generation = IDLE_GENERATION }: CreateQueueOptions = {},
) =>
  useConversationQueue(() => ({
    conversationId,
    conversationType,
    generation: generation as never,
    modelId: "gpt-5",
    modelVendor: "OpenAICodex" as const,
    modelReasoningEffort: undefined,
  }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [{ id: "queued-one", kind: "Queued" }];
  mocks.queryError = undefined;
});

test("sends a queued row under its own id so its attachments stay addressed", () => {
  const dispose = $effect.root(() => {
    const queue = createQueue("conversation-one");

    flushSync();
    queue.sendNow("queued-one");
  });

  expect(mocks.mutate).toHaveBeenCalledOnce();

  const [mutator, args] = mocks.mutate.mock.calls[0] ?? [];

  expect(mutator).toBe("sendQueuedMessageNow");
  expect(args?.queuedMessageId).toBe("queued-one");
  expect(args?.userMessageId).toBe("queued-one");

  dispose();
});

test("reports the queue as unavailable only while its query is errored", () => {
  const dispose = $effect.root(() => {
    const queue = createQueue("conversation-one");

    flushSync();
    expect(queue.unavailable).toBe(false);

    mocks.queryError = new Error("connection closed");

    expect(queue.unavailable).toBe(true);
  });

  dispose();
});

test("retries the queue query once per call", () => {
  const dispose = $effect.root(() => {
    const queue = createQueue("conversation-one");

    flushSync();
    queue.retry();
  });

  expect(mocks.refetch).toHaveBeenCalledOnce();

  dispose();
});

test("resumes the queue for the current conversation", () => {
  const dispose = $effect.root(() => {
    const queue = createQueue("conversation-one");

    flushSync();
    queue.resume();
  });

  expect(mocks.mutate).toHaveBeenCalledOnce();
  expect(mocks.mutate).toHaveBeenCalledWith("resumeQueue", { conversationId: "conversation-one" });

  dispose();
});

test("stays quiet when resuming without a conversation", () => {
  const dispose = $effect.root(() => {
    const queue = createQueue(undefined);

    flushSync();
    queue.resume();
  });

  expect(mocks.mutate).not.toHaveBeenCalled();

  dispose();
});

test.each([
  ["reintersect", ACTIVE_GENERATION, 1],
  ["codex", ACTIVE_GENERATION, 0],
  ["codex", IDLE_GENERATION, 1],
] as const)(
  "sends a queued row now for %s only when it can steer the running turn",
  (conversationType, generation, calls) => {
    const dispose = $effect.root(() => {
      const queue = createQueue("conversation-one", { conversationType, generation });

      flushSync();
      queue.sendNow("queued-one");
    });

    expect(mocks.mutate).toHaveBeenCalledTimes(calls);

    dispose();
  },
);
