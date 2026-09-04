import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { createComposerSend } from "./useComposerSend.svelte";

interface MutationArgs {
  readonly [key: string]: unknown;
}

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  server: () => Promise.resolve({ type: "success" as const }),
  onGenerationRejected: vi.fn(),
  onGenerationQueued: vi.fn(),
  onConversationCreated: vi.fn(),
  onConversationCreateFailed: vi.fn(),
  onScrollToEnd: vi.fn(),
  toastError: vi.fn(),
  pushState: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      startGeneration: (args: MutationArgs) => ({ name: "startGeneration", args }),
      steerGeneration: (args: MutationArgs) => ({ name: "steerGeneration", args }),
      enqueueMessage: (args: MutationArgs) => ({ name: "enqueueMessage", args }),
      compactConversation: (args: MutationArgs) => ({ name: "compactConversation", args }),
      enqueueCompaction: (args: MutationArgs) => ({ name: "enqueueCompaction", args }),
    },
  },
}));

vi.mock("@reintersect/zero/mutations", () => ({
  assistantPlaceholderMessage: (id: string) => ({ id, role: "assistant", parts: [] }),
  nextQueuePosition: () => "a1",
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    mutate: (request: unknown) => {
      mocks.mutate(request);
      return { server: mocks.server() };
    },
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: vi.fn(), isPendingFor: () => false }),
}));

vi.mock("$app/navigation", () => ({ pushState: mocks.pushState }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => "analytics-session" }));
vi.mock("$lib/components/agents/model", () => ({ markSendReveal: () => 1000 }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError, info: vi.fn() } }));

const IDLE_GENERATION = {
  isGenerating: false,
  isPending: false,
  isStopping: false,
} as unknown as GenerationControlState;

const ACTIVE_GENERATION = {
  isGenerating: true,
  isPending: false,
  isStopping: false,
} as unknown as GenerationControlState;

const content = { type: "doc", content: [] };

const createInputs = (generation: GenerationControlState = IDLE_GENERATION) => {
  const chat = { id: "conversation-one", messages: [] } as unknown as Chat<AgentUIMessage>;

  return {
    chat,
    inputs: () => ({
      chat,
      chatId: "conversation-one",
      generation,
      isCompacting: false,
      turnPhase: "settled" as const,
      hasHistory: true,
      modelId: "gpt-5",
      modelVendor: "OpenAICodex" as const,
      modelReasoningEffort: undefined,
      lastQueuedPosition: null,
      onConversationCreated: mocks.onConversationCreated,
      onConversationCreateFailed: mocks.onConversationCreateFailed,
      onGenerationQueued: mocks.onGenerationQueued,
      onGenerationRejected: mocks.onGenerationRejected,
      onScrollToEnd: mocks.onScrollToEnd,
    }),
  };
};

const createFirstSendInputs = () => {
  const { chat, inputs } = createInputs();

  return { chat, inputs: () => ({ ...inputs(), chatId: undefined }) };
};

const lastMutation = () =>
  mocks.mutate.mock.calls.at(-1)?.[0] as { name: string; args: MutationArgs };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.server = () => Promise.resolve({ type: "success" as const });
});

test("finalizes attachments before pushing the optimistic turn and sends the finalized ids", async () => {
  const { chat, inputs } = createInputs();
  const composerSend = createComposerSend(inputs);
  const finalized: string[] = [];

  const outcome = await composerSend.send(content, {
    userMessageId: "user-one",
    finalize: () => {
      expect(chat.messages).toStrictEqual([]);
      expect(mocks.mutate).not.toHaveBeenCalled();
      finalized.push("file-one");
      return Promise.resolve(["file-one"]);
    },
  });

  expect(outcome).toBe("queued");
  expect(finalized).toStrictEqual(["file-one"]);
  expect(lastMutation().name).toBe("startGeneration");
  expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one"]);
  expect(lastMutation().args.userMessage).toStrictEqual({ id: "user-one", content });
});

test("removes the optimistic turn and never mutates when finalize rejects", async () => {
  const { chat, inputs } = createInputs();
  const composerSend = createComposerSend(inputs);

  const outcome = await composerSend.send(content, {
    userMessageId: "user-one",
    finalize: () => Promise.reject(new Error("upload gone")),
  });

  expect(outcome).toBe("rejected");
  expect(chat.messages).toStrictEqual([]);
  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(mocks.toastError).toHaveBeenCalledOnce();
});

test("removes the optimistic turn and reports a server rejection", async () => {
  const { chat, inputs } = createInputs();
  const composerSend = createComposerSend(inputs);

  mocks.server = () => Promise.reject(new Error("nope"));

  const outcome = await composerSend.send(content);

  expect(outcome).toBe("rejected");
  expect(chat.messages).toStrictEqual([]);
  expect(mocks.onGenerationRejected).toHaveBeenCalledOnce();
});

test("steers with the finalized ids and never touches the chat messages", async () => {
  const { chat, inputs } = createInputs(ACTIVE_GENERATION);
  const composerSend = createComposerSend(inputs);

  const outcome = await composerSend.steer(content, {
    userMessageId: "user-one",
    finalize: () => Promise.resolve(["file-one"]),
  });

  expect(outcome).toBe("steered");
  expect(chat.messages).toStrictEqual([]);
  expect(lastMutation().name).toBe("steerGeneration");
  expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one"]);
  expect(lastMutation().args.userMessage).toStrictEqual({ id: "user-one", content });
});

test("enqueues under the draft message id after finalizing", async () => {
  const { chat, inputs } = createInputs(ACTIVE_GENERATION);
  const composerSend = createComposerSend(inputs);
  const order: string[] = [];

  mocks.mutate.mockImplementation(() => order.push("mutate"));

  const outcome = await composerSend.send(content, {
    userMessageId: "queued-one",
    finalize: () => {
      order.push("finalize");
      return Promise.resolve(["file-one"]);
    },
  });

  expect(outcome).toBe("enqueued");
  expect(order).toStrictEqual(["finalize", "mutate"]);
  expect(chat.messages).toStrictEqual([]);
  expect(lastMutation().name).toBe("enqueueMessage");
  expect(lastMutation().args.id).toBe("queued-one");
  expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one"]);
});

test("keeps the queue row out of the database when finalize rejects", async () => {
  const { inputs } = createInputs(ACTIVE_GENERATION);
  const composerSend = createComposerSend(inputs);

  const outcome = await composerSend.send(content, {
    userMessageId: "queued-one",
    finalize: () => Promise.reject(new Error("upload gone")),
  });

  expect(outcome).toBe("rejected");
  expect(mocks.mutate).not.toHaveBeenCalled();
});

test("navigates into the conversation created by a first send", async () => {
  const { inputs } = createFirstSendInputs();
  const composerSend = createComposerSend(inputs);

  const outcome = await composerSend.send(content);

  expect(outcome).toBe("queued");
  expect(mocks.pushState).toHaveBeenCalledWith("/agents/conversation-one", {
    activeAgentConversationId: "conversation-one",
  });
  expect(mocks.onConversationCreated).toHaveBeenCalledOnce();
});

test("stays on the agents index when finalize rejects on a first send", async () => {
  const { chat, inputs } = createFirstSendInputs();
  const composerSend = createComposerSend(inputs);

  const outcome = await composerSend.send(content, {
    userMessageId: "user-one",
    finalize: () => Promise.reject(new Error("upload gone")),
  });

  expect(outcome).toBe("rejected");
  expect(mocks.pushState).not.toHaveBeenCalled();
  expect(mocks.onConversationCreated).not.toHaveBeenCalled();
  expect(mocks.onConversationCreateFailed).not.toHaveBeenCalled();
  expect(chat.messages).toStrictEqual([]);
});

test("unwinds the navigation when the server rejects a first send", async () => {
  const { chat, inputs } = createFirstSendInputs();
  const composerSend = createComposerSend(inputs);

  mocks.server = () => Promise.reject(new Error("nope"));

  const outcome = await composerSend.send(content);

  expect(outcome).toBe("rejected");
  expect(mocks.pushState.mock.lastCall).toStrictEqual(["/agents", {}]);
  expect(mocks.onConversationCreateFailed).toHaveBeenCalledOnce();
  expect(mocks.onGenerationRejected).toHaveBeenCalledOnce();
  expect(chat.messages).toStrictEqual([]);
});

test("leaves the route alone when a send fails inside an existing conversation", async () => {
  const { inputs } = createInputs();
  const composerSend = createComposerSend(inputs);

  mocks.server = () => Promise.reject(new Error("nope"));

  const outcome = await composerSend.send(content);

  expect(outcome).toBe("rejected");
  expect(mocks.pushState).not.toHaveBeenCalled();
  expect(mocks.onConversationCreateFailed).not.toHaveBeenCalled();
});

test("allows compaction only with a model, a conversation, and history", () => {
  const { inputs } = createInputs();

  expect(createComposerSend(inputs).canCompact).toBe(true);
  expect(createComposerSend(() => ({ ...inputs(), chatId: undefined })).canCompact).toBe(false);
  expect(createComposerSend(() => ({ ...inputs(), hasHistory: false })).canCompact).toBe(false);
});
