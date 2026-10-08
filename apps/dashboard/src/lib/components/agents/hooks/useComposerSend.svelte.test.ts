import type { ConversationType } from "@reintersect/database/browser";
import type { AutoShareIntent } from "$lib/components/agents/conversation/draftSharing.svelte";
import type { PendingSend } from "./pendingSendTypes";
import type { GenerationControlState } from "./useGenerationControl.svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { AgentChat } from "$lib/components/agents/live";
import { createComposerSend } from "./useComposerSend.svelte";

interface MutationArgs {
  readonly [key: string]: unknown;
}

interface MutationOptions {
  readonly mutator: (args: MutationArgs) => unknown;
  readonly onSuccess?: (args: MutationArgs) => void;
  readonly onError?: (failure: unknown, args: MutationArgs) => void;
}

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  server: (): Promise<void> => Promise.resolve(),
  onGenerationRejected: vi.fn(),
  onGenerationQueued: vi.fn(),
  onConversationCreated: vi.fn(),
  onConversationCreateFailed: vi.fn(),
  onScrollToEnd: vi.fn(),
  capture: vi.fn(),
  pushState: vi.fn(),
  pending: new Map<string, PendingSend>(),
  destroy: [] as Array<() => void>,
}));

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  onDestroy: (callback: () => void) => mocks.destroy.push(callback),
}));
vi.mock("./pendingSendContext.svelte", () => ({ usePendingSendContext: () => mocks.pending }));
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
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => MutationOptions) => ({
    mutate: (args: MutationArgs) => {
      const invocation = options();
      mocks.mutate(invocation.mutator(args));
      return mocks.server().then(
        () => invocation.onSuccess?.(args),
        (error) => invocation.onError?.(error, args),
      );
    },
    isPendingFor: () => false,
  }),
}));
vi.mock("$app/navigation", () => ({ pushState: mocks.pushState }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => "analytics-session" }));
vi.mock("$lib/components/agents/model", () => ({ markSendReveal: () => 1000 }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), info: vi.fn() } }));

const IDLE = {
  isGenerating: false,
  isPending: false,
  isStopping: false,
} as unknown as GenerationControlState;
const ACTIVE = {
  isGenerating: true,
  isPending: false,
  isStopping: false,
} as unknown as GenerationControlState;
const content = { type: "doc", content: [] };
const createInputs = (
  generation: GenerationControlState = IDLE,
  conversationType: ConversationType = "reintersect",
) => {
  const chat = { id: "conversation-one", messages: [] } as unknown as AgentChat;
  return {
    chat,
    chatId: "conversation-one" as string | undefined,
    conversationType,
    generation,
    isCompacting: false,
    turnPhase: () => "settled" as const,
    hasHistory: true,
    modelId: "gpt-5",
    modelVendor: "OpenAICodex" as const,
    modelReasoningEffort: undefined,
    lastQueuedPosition: null,
    autoShare: "share" as AutoShareIntent | undefined,
    onConversationCreated: mocks.onConversationCreated,
    onConversationCreateFailed: mocks.onConversationCreateFailed,
    onGenerationQueued: mocks.onGenerationQueued,
    onGenerationRejected: mocks.onGenerationRejected,
    onScrollToEnd: mocks.onScrollToEnd,
  };
};
const lastMutation = () =>
  mocks.mutate.mock.calls.at(-1)?.[0] as { name: string; args: MutationArgs };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending.clear();
  mocks.destroy.splice(0);
  mocks.server = () => Promise.resolve();
});

test("sends the owner's sharing choice only with a new chat", async () => {
  const autoShareFor = async (overrides: { chatId?: string; autoShare?: AutoShareIntent }) => {
    const inputs = { ...createInputs(), chatId: undefined, ...overrides };

    await createComposerSend(() => inputs).send(content);

    return lastMutation().args.autoShare;
  };

  expect(await autoShareFor({ autoShare: "share" })).toStrictEqual({
    _tag: "share",
    shareId: expect.any(String),
  });
  expect(await autoShareFor({ autoShare: "keepPrivate" })).toStrictEqual({ _tag: "keepPrivate" });
  expect(await autoShareFor({ autoShare: undefined })).toBeUndefined();
  expect(await autoShareFor({ chatId: "conversation-one", autoShare: "share" })).toBeUndefined();
});

test("immediately mutates all attachments while server copying is stalled", async () => {
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);
  const result = send.send(content, {
    userMessageId: "user-one",
    attachmentIds: ["file-one", "file-two"],
  });

  expect(mocks.mutate).toHaveBeenCalledOnce();
  expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one", "file-two"]);
  expect(inputs.chat.messages[0]).toMatchObject({ id: "user-one", role: "user" });
  expect(send.pendingMessage("user-one")?.status).toBe("sending");
  expect(mocks.onGenerationQueued).not.toHaveBeenCalled();
  expect(await result).toBe("pending");
  expect(mocks.onScrollToEnd).toHaveBeenCalledOnce();

  server.resolve();
  await server.promise;
  expect(mocks.onGenerationQueued).toHaveBeenCalledOnce();
  expect(send.pendingMessage("user-one")).toBeUndefined();
});

test("allows a distinct queued attachment send while the active start awaits acknowledgement", async () => {
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);

  await send.send(content, { userMessageId: "first-message", attachmentIds: [] });
  expect(send.canSend).toBe(false);

  inputs.generation = ACTIVE;
  expect(send.canSend).toBe(true);
  await send.send(content, {
    userMessageId: "queued-message",
    attachmentIds: ["queued-file"],
  });

  expect(lastMutation()).toMatchObject({
    name: "enqueueMessage",
    args: { id: "queued-message", attachmentIds: ["queued-file"] },
  });
  expect(send.pendingMessage("first-message")?.status).toBe("sending");
  expect(send.pendingMessage("queued-message")?.status).toBe("sending");
  expect(mocks.mutate).toHaveBeenCalledTimes(2);
  expect(send.canSend).toBe(true);
  server.resolve();
  await server.promise;
});

test("retains a rejected send inline without restoring the composer", async () => {
  mocks.server = () => Promise.reject(new Error("copy failed"));
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);

  expect(
    await send.send(content, {
      userMessageId: "user-one",
      attachmentIds: ["file-one"],
    }),
  ).toBe("pending");
  expect(send.pendingMessage("user-one")?.status).toBe("failed");
  expect(send.pendingMessages[0]).toMatchObject({
    id: "user-one",
    parts: [{ type: "data-userContent", data: content }],
  });
  expect(inputs.chat.messages).toStrictEqual([]);
  expect(mocks.onGenerationQueued).not.toHaveBeenCalled();
  expect(mocks.onGenerationRejected).not.toHaveBeenCalled();
  expect(mocks.capture).toHaveBeenCalledWith(
    "agent_message_send_failed",
    expect.objectContaining({
      conversation_id: "conversation-one",
      message_id: "user-one",
      stage: "submission",
      agent_kind: "reintersect",
    }),
  );
});

test.each(["start", "steer"] as const)(
  "sends the conversation's agent with a %s and reports it on failure",
  async (kind) => {
    mocks.server = () => Promise.reject(new Error("refused"));
    const inputs = createInputs(kind === "steer" ? ACTIVE : IDLE, "claudeCode");
    const send = createComposerSend(() => inputs);
    const action = kind === "start" ? send.send : send.steer;

    await action(content, { userMessageId: "user-one", attachmentIds: [] });

    expect(lastMutation().args.conversationType).toBe("claudeCode");
    expect(send.pendingMessage("user-one")?.conversationType).toBe("claudeCode");
    expect(mocks.capture).toHaveBeenCalledWith(
      "agent_message_send_failed",
      expect.objectContaining({ send_kind: kind, agent_kind: "claudeCode" }),
    );
  },
);

test("reports the agent a queued send was made with after the view changes agent", async () => {
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  const inputs = createInputs(ACTIVE, "claudeCode");
  const send = createComposerSend(() => inputs);

  await send.send(content, { userMessageId: "user-one", attachmentIds: [] });
  inputs.conversationType = "reintersect";
  server.reject(new Error("refused"));
  await server.promise.catch(() => undefined);

  expect(lastMutation().name).toBe("enqueueMessage");
  expect(mocks.capture).toHaveBeenCalledWith(
    "agent_message_send_failed",
    expect.objectContaining({ send_kind: "queue", agent_kind: "claudeCode" }),
  );
});

test("does not steer an agent that cannot take guidance mid-turn", async () => {
  const inputs = createInputs(ACTIVE, "codex");
  const send = createComposerSend(() => inputs);

  expect(send.canSteer).toBe(false);
  expect(await send.steer(content)).toBe("rejected");
  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(createComposerSend(() => createInputs(ACTIVE)).canSteer).toBe(true);
});

test("retries the exact mutation once after a lost acknowledgement", async () => {
  mocks.server = () => Promise.reject(new Error("acknowledgement lost"));
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);

  await send.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  const original = lastMutation();
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  send.retry("user-one");
  send.retry("user-one");

  expect(mocks.mutate).toHaveBeenCalledTimes(2);
  expect(lastMutation()).toStrictEqual(original);
  expect(send.pendingMessage("user-one")?.status).toBe("sending");
  server.resolve();
  await server.promise;
  expect(send.pendingMessages).toStrictEqual([]);
  expect(mocks.onGenerationQueued).toHaveBeenCalledOnce();
});

test.each(["queue", "steer"] as const)(
  "immediately mutates %s with uploaded attachments",
  async (kind) => {
    const server = Promise.withResolvers<void>();
    mocks.server = () => server.promise;
    const inputs = createInputs(ACTIVE);
    const send = createComposerSend(() => inputs);
    const action = kind === "queue" ? send.send : send.steer;
    const result = action(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(lastMutation().name).toBe(kind === "queue" ? "enqueueMessage" : "steerGeneration");
    expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one"]);
    expect(inputs.chat.messages).toStrictEqual([]);
    expect(await result).toBe("pending");
    server.resolve();
    await server.promise;
  },
);

test("gives a first send a stable route immediately before acceptance", async () => {
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  const inputs = { ...createInputs(), chatId: undefined };
  const send = createComposerSend(() => inputs);

  await send.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  expect(send.pendingMessages).toHaveLength(1);
  expect(mocks.pushState).toHaveBeenCalledWith("/agents/conversation-one", {
    activeAgentConversationId: "conversation-one",
  });
  server.resolve();
  await server.promise;
  expect(mocks.pushState).toHaveBeenCalledWith("/agents/conversation-one", {
    activeAgentConversationId: "conversation-one",
  });
});

test("a rejected first send remains recoverable without route rollback", async () => {
  mocks.server = () => Promise.reject(new Error("copy failed"));
  const inputs = { ...createInputs(), chatId: undefined };
  const send = createComposerSend(() => inputs);

  await send.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  expect(send.pendingMessage("user-one")?.status).toBe("failed");
  expect(mocks.pushState).toHaveBeenCalledOnce();
  expect(mocks.onConversationCreateFailed).not.toHaveBeenCalled();
});

test("navigation cannot retarget a retry or redirect another conversation", async () => {
  const current = { value: { ...createInputs(), chatId: undefined as string | undefined } };
  const send = createComposerSend(() => current.value);
  mocks.server = () => Promise.reject(new Error("copy failed"));

  await send.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  const original = lastMutation();
  mocks.pushState.mockClear();
  current.value = { ...createInputs(), chatId: "conversation-two" };
  expect(send.pendingMessages).toStrictEqual([]);
  mocks.server = () => Promise.resolve();
  send.retry("user-one");
  await Promise.resolve();

  expect(lastMutation()).toStrictEqual(original);
  expect(mocks.pushState).not.toHaveBeenCalled();
  expect(current.value.chat.messages).toStrictEqual([]);
});

test("later draft changes cannot alter captured attachment ids", async () => {
  mocks.server = () => Promise.reject(new Error("copy failed"));
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);
  const ids = ["file-one"];

  await send.send(content, { userMessageId: "user-one", attachmentIds: ids });
  ids.push("another-draft");
  mocks.server = () => Promise.resolve();
  send.retry("user-one");
  await Promise.resolve();
  expect(lastMutation().args.attachmentIds).toStrictEqual(["file-one"]);
});

test("compaction still requires a model, conversation, and history", () => {
  const inputs = createInputs();
  expect(createComposerSend(() => inputs).canCompact).toBe(true);
  expect(createComposerSend(() => ({ ...inputs, chatId: undefined })).canCompact).toBe(false);
  expect(createComposerSend(() => ({ ...inputs, hasHistory: false })).canCompact).toBe(false);
});

test("pending identity reads do not evaluate the tail-dependent turn phase", () => {
  const turnPhase = vi.fn((): never => {
    throw new Error("turn phase reads the pending tail");
  });
  const send = createComposerSend(() => ({ ...createInputs(), turnPhase }));

  expect(send.pendingMessages).toEqual([]);
  expect(send.canSend).toBe(true);
  expect(turnPhase).not.toHaveBeenCalled();
});

test("retains a failed receipt across layout destruction and retries through the new hook", async () => {
  mocks.server = () => Promise.reject(new Error("copy failed"));
  const originalInputs = createInputs();
  const original = createComposerSend(() => originalInputs);
  await original.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  const firstMutation = lastMutation();

  for (const destroy of mocks.destroy) destroy();
  const restoredInputs = createInputs();
  const restored = createComposerSend(() => restoredInputs);
  expect(restored.pendingMessage("user-one")?.status).toBe("failed");
  mocks.server = () => Promise.resolve();
  restored.retry("user-one");
  await Promise.resolve();

  expect(lastMutation()).toStrictEqual(firstMutation);
  expect(originalInputs.chat.messages).toEqual([]);
  expect(restoredInputs.chat.messages[0]?.id).toBe("user-one");
  expect(mocks.onGenerationQueued).toHaveBeenCalledOnce();
});

test("server acceptance after layout destruction cannot navigate or resume a disposed chat", async () => {
  const server = Promise.withResolvers<void>();
  mocks.server = () => server.promise;
  const originalInputs = { ...createInputs(), chatId: undefined };
  const original = createComposerSend(() => originalInputs);
  await original.send(content, { userMessageId: "user-one", attachmentIds: ["file-one"] });
  mocks.pushState.mockClear();
  for (const destroy of mocks.destroy) destroy();
  server.resolve();
  await server.promise;

  expect(mocks.pending.size).toBe(0);
  expect(mocks.pushState).not.toHaveBeenCalled();
  expect(mocks.onGenerationQueued).not.toHaveBeenCalled();
});

test("reconciles a failed acknowledgement only after every attachment has a final synchronized path", async () => {
  mocks.server = () => Promise.reject(new Error("lost acknowledgement"));
  const inputs = createInputs();
  const send = createComposerSend(() => inputs);
  await send.send(content, { userMessageId: "user-one", attachmentIds: ["file-one", "file-two"] });
  const attachment = (id: string, objectUrl: string) => ({
    id,
    position: 0,
    fileUpload: { id, objectUrl, fileName: "photo.png", mimeType: "image/png", fileSize: 128 },
  });
  const event = {
    id: "event",
    sortPath: "event",
    userMessage: {
      id: "user-one",
      content,
      createdAt: 1,
      attachments: [
        attachment("file-one", "final/file-one"),
        attachment("file-two", "unfinished/file-two"),
      ],
    },
  };

  send.reconcile([event]);
  expect(send.pendingMessage("user-one")?.status).toBe("failed");
  send.reconcile([
    {
      ...event,
      userMessage: {
        ...event.userMessage,
        attachments: [
          attachment("file-one", "final/file-one"),
          attachment("file-two", "final/file-two"),
        ],
      },
    },
  ]);

  expect(send.pendingMessage("user-one")).toBeUndefined();
  expect(mocks.mutate).toHaveBeenCalledOnce();
});

test("keeps reactive message content readable when Zero freezes mutation arguments", async () => {
  const chat = new AgentChat({
    id: "conversation-one",
    sink: { schedule: () => {}, flush: () => {} },
  });
  const inputs = { ...createInputs(), chat };
  const send = createComposerSend(() => inputs);
  const document = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  };
  const readContent = () => {
    const part = chat.messages[0]?.parts.find((candidate) => candidate.type === "data-userContent");
    return part?.data.content;
  };

  mocks.mutate.mockImplementationOnce(({ args }) => {
    expect(readContent()).toEqual(document.content);
    Object.freeze(args.userMessage.content.content);
    Object.freeze(args.userMessage.content);
  });

  await send.send(document);

  expect(readContent()).toEqual(document.content);
  expect(Object.isFrozen(document)).toBe(false);
});

test("never puts reactive prompt content into the chat's raw messages", async () => {
  const chat = new AgentChat({
    id: "conversation-one",
    sink: { schedule: () => {}, flush: () => {} },
  });
  const inputs = { ...createInputs(), chat };
  const send = createComposerSend(() => inputs);
  const document = $state({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  });

  await send.send(document);

  expect(chat.messages.map(({ id, role }) => ({ id, role }))).toMatchObject([
    { role: "user" },
    { role: "assistant" },
  ]);
  expect(() => structuredClone(chat.messages)).not.toThrow();
});
