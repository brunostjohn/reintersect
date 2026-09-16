import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatTransport, UIMessageChunk } from "ai";
import { Chat } from "@ai-sdk/svelte";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { describe, expect, it, vi } from "vitest";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";

const replay = vi.hoisted(() => ({
  chunks: [] as unknown[],
  transportOptions: undefined as unknown,
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();

  class ReplayTransport {
    constructor(options: unknown) {
      replay.transportOptions = options;
    }

    sendMessages() {
      return Promise.reject(new Error("unexpected send"));
    }

    reconnectToStream() {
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

const deps: ConversationSessionDeps = {
  modelId: () => "model-a",
  modelVendor: () => "AnthropicClaudeCode",
  modelReasoningEffort: () => undefined,
  analyticsSessionId: () => "session-1",
  resumeSeed: () => undefined,
  ongoingStreamId: () => null,
  trailingReplyLanded: () => false,
  regenerateReply: () => {},
};

interface SendRequestOptions {
  prepareSendMessagesRequest: (input: {
    id: string;
    messages: AgentUIMessage[];
    body?: Record<string, unknown>;
  }) => { body: Record<string, unknown> };
}

const userMessage = (id: string) => ({ id, role: "user", parts: [] }) as unknown as AgentUIMessage;

const assistantMessage = (id: string) =>
  ({ id, role: "assistant", parts: [] }) as unknown as AgentUIMessage;

const completedAssistant = (id: string, text: string) =>
  ({
    id,
    role: "assistant",
    parts: [{ type: "step-start" }, { type: "text", text, state: "done" }],
  }) as unknown as AgentUIMessage;

const partialAssistant = (id: string, text: string) =>
  ({
    id,
    role: "assistant",
    parts: [{ type: "step-start" }, { type: "text", text, state: "streaming" }],
  }) as unknown as AgentUIMessage;

const placeholder = (id: string) =>
  assistantPlaceholderMessage(id, 1000) as unknown as AgentUIMessage;

const replayOf = (messageId: string, text: string): UIMessageChunk[] => [
  { type: "start", messageId },
  { type: "start-step" },
  { type: "text-start", id: "fixturetext" },
  { type: "text-delta", id: "fixturetext", delta: text },
  { type: "text-end", id: "fixturetext" },
  { type: "finish-step" },
  { type: "finish" },
];

const replayTransport = (chunks: UIMessageChunk[]): ChatTransport<AgentUIMessage> => ({
  sendMessages: () => Promise.reject(new Error("unexpected send")),
  reconnectToStream: () =>
    Promise.resolve(
      new ReadableStream<UIMessageChunk>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }),
    ),
});

const textOf = (message: AgentUIMessage) =>
  message.parts.flatMap((part) => (part.type === "text" ? [part.text] : []));

const idsOf = (session: ConversationSession) => session.chat.messages.map(({ id }) => id);

const makeSession = (id?: string, resetToken = 0, seedMessages: AgentUIMessage[] = []) =>
  new ConversationSession({ id, resetToken, seedMessages, deps });

const makeSeededSession = (resumeSeed: ConversationSessionDeps["resumeSeed"]) =>
  makeSessionWith({ resumeSeed });

const makeSessionWith = (overrides: Partial<ConversationSessionDeps>) =>
  new ConversationSession({
    id: "convo-a",
    resetToken: 0,
    seedMessages: [],
    deps: { ...deps, ...overrides },
  });

const settleMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

const settled = (session: ConversationSession) =>
  vi.waitFor(() => expect(session.isAttachedToStream).toBe(false));

describe("ConversationSession", () => {
  it("mints a chat id when constructed without one and adopts a given id", () => {
    const minted = makeSession();
    const explicit = makeSession("convo-a");

    expect(minted.chat.id.length).toBeGreaterThan(0);
    expect(minted.routeId).toBeUndefined();
    expect(explicit.chat.id).toBe("convo-a");
    expect(explicit.routeId).toBe("convo-a");
  });

  it("starts with fresh latches, overrides, and seed messages", () => {
    const seeded = makeSession("convo-a", 3, [userMessage("m1")]);

    expect(seeded.resetToken).toBe(3);
    expect(seeded.chat.messages.map(({ id }) => id)).toEqual(["m1"]);
    expect(seeded.isAttachedToStream).toBe(false);
    expect(seeded.waitForOwnStream).toBe(false);
    expect(seeded.reconnects).toEqual({ streamId: "", attempts: 0 });
    expect(seeded.sendRejection).toBeUndefined();
    expect(seeded.modelIdOverride).toBeNull();
    expect(seeded.hasModelReasoningEffortOverride).toBe(false);
  });

  it("keeps stream latches owned by the session that attached", async () => {
    const first = makeSession("convo-a");
    const second = makeSession("convo-b");

    const deferred: { resolve: () => void } = { resolve: () => {} };
    first.chat.resumeStream = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          deferred.resolve = resolve;
        }),
    );

    first.attachToStream();
    first.attachToStream();
    expect(first.chat.resumeStream).toHaveBeenCalledTimes(1);
    expect(first.isAttachedToStream).toBe(true);

    second.waitForOwnStream = true;
    deferred.resolve();
    await settleMicrotasks();

    expect(first.isAttachedToStream).toBe(false);
    expect(first.waitForOwnStream).toBe(false);
    expect(second.waitForOwnStream).toBe(true);
  });

  it("dispose stops the chat and deadens attach and queue handlers", () => {
    const session = makeSession("convo-a");
    session.chat.stop = vi.fn(async () => {});
    session.chat.resumeStream = vi.fn(async () => {});

    session.dispose();
    expect(session.chat.stop).toHaveBeenCalledTimes(1);

    session.attachToStream();
    session.handleGenerationQueued();
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.isAttachedToStream).toBe(false);
    expect(session.waitForOwnStream).toBe(false);
  });

  it("matches its route id and any conversation it created", () => {
    const session = makeSession("convo-a");

    expect(session.matches(undefined)).toBe(false);
    expect(session.matches("convo-a")).toBe(true);
    expect(session.matches("convo-b")).toBe(false);

    const fresh = makeSession();
    fresh.handleConversationCreated("convo-created");
    expect(fresh.createdConversationId).toBe("convo-created");
    expect(fresh.matches("convo-created")).toBe(true);
  });

  it("queued and rejected handlers write their own session", () => {
    const session = makeSession("convo-a");
    session.chat.resumeStream = vi.fn(async () => {});
    session.sendRejection = {
      kind: "internal",
      phase: "failed",
      provider: null,
      title: "old",
      detail: "old",
      retryable: false,
    };

    session.handleGenerationQueued();
    expect(session.sendRejection).toBeUndefined();
    expect(session.waitForOwnStream).toBe(true);
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);

    session.handleGenerationRejected(new Error("nope"));
    expect(session.sendRejection?.title).toBe("Couldn't send that message");
    expect(session.sendRejection?.retryable).toBe(false);
  });

  it("retryTransport regenerates a dead trailing reply through the rewrite path and reattaches otherwise", () => {
    const regenerateReply = vi.fn();
    const session = makeSessionWith({ regenerateReply });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.reconnects = { streamId: "s1", attempts: 4 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(regenerateReply).toHaveBeenCalledExactlyOnceWith("m2");
    expect(session.chat.regenerate).not.toHaveBeenCalled();
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.reconnects).toEqual({ streamId: "", attempts: 0 });

    session.chat.messages = [userMessage("m1")];
    session.retryTransport();
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);
    expect(regenerateReply).toHaveBeenCalledTimes(1);
  });

  it("retryTransport only clears the error when the trailing reply already landed", () => {
    const regenerateReply = vi.fn();
    const session = makeSessionWith({ regenerateReply, trailingReplyLanded: () => true });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.clearError = vi.fn();
    session.reconnects = { streamId: "s1", attempts: 4 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(session.chat.clearError).toHaveBeenCalledTimes(1);
    expect(regenerateReply).not.toHaveBeenCalled();
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.reconnects).toEqual({ streamId: "", attempts: 0 });
  });

  it("records whether the last request resumed a stream or sent a message", async () => {
    const session = makeSession("convo-a");
    expect(session.lastRequest).toBeNull();

    session.attachToStream();
    await settled(session);
    expect(session.lastRequest).toBe("resume");

    await session.chat.sendMessage({ text: "hello" });
    expect(session.lastRequest).toBe("send");
  });

  it("dismissTransportError clears the rejection and the chat error without a request", () => {
    const session = makeSession("convo-a");
    session.chat.clearError = vi.fn();
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.handleGenerationRejected(new Error("nope"));
    expect(session.sendRejection).toBeDefined();

    session.dismissTransportError();
    expect(session.sendRejection).toBeUndefined();
    expect(session.chat.clearError).toHaveBeenCalledTimes(1);
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.chat.regenerate).not.toHaveBeenCalled();
  });

  it("sends the model selection and analytics session id with every message request", async () => {
    const session = makeSession("convo-a");
    await session.chat.sendMessage({ text: "hello" });

    const { prepareSendMessagesRequest } = replay.transportOptions as SendRequestOptions;
    const request = prepareSendMessagesRequest({
      id: "convo-a",
      messages: [userMessage("m1")],
      body: { streamId: "stream-1" },
    });

    expect(request.body).toStrictEqual({
      id: "convo-a",
      message: userMessage("m1"),
      modelId: "model-a",
      modelProvider: "AnthropicClaudeCode",
      reasoningEffort: undefined,
      posthogSessionId: "session-1",
      streamId: "stream-1",
    });
  });

  it("retryTransport resumes a still-live stream instead of regenerating", () => {
    const regenerateReply = vi.fn();
    const session = makeSessionWith({ ongoingStreamId: () => "stream-1", regenerateReply });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.reconnects = { streamId: "stream-1", attempts: 8 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);
    expect(session.chat.regenerate).not.toHaveBeenCalled();
    expect(regenerateReply).not.toHaveBeenCalled();
    expect(session.reconnects).toEqual({ streamId: "", attempts: 0 });
  });

  it("attachToStream clears a lingering error before resuming", () => {
    const session = makeSession("convo-a");
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.clearError = vi.fn();
    Object.defineProperty(session.chat, "status", { value: "error", configurable: true });

    session.attachToStream();
    expect(session.chat.clearError).toHaveBeenCalledTimes(1);
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);
  });

  it("setModelOverrides records the full override set", () => {
    const session = makeSession("convo-a");

    session.setModelOverrides("model-b", "OpenAICodex", "high");
    expect(session.modelIdOverride).toBe("model-b");
    expect(session.modelVendorOverride).toBe("OpenAICodex");
    expect(session.modelReasoningEffortOverride).toBe("high");
    expect(session.hasModelReasoningEffortOverride).toBe(true);
  });
});

describe("attachToStream seeding", () => {
  it("a resumed stream with a new message id starts a fresh assistant message", async () => {
    const chat = new Chat<AgentUIMessage>({
      id: "convo-a",
      messages: [completedAssistant("a1", "First reply")],
      transport: replayTransport(replayOf("a2", "Second reply")),
    });

    await chat.resumeStream();

    expect(chat.messages.map(({ id }) => id)).toEqual(["a1", "a2"]);
    expect(textOf(chat.messages[0] as AgentUIMessage)).toEqual(["First reply"]);
    expect(textOf(chat.messages[1] as AgentUIMessage)).toEqual(["Second reply"]);
  });

  it("seeds a foreign attach from Zero so the stream continues the empty placeholder", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSeededSession(() => [
      userMessage("u1"),
      completedAssistant("a1", "First reply"),
      userMessage("uB2"),
      placeholder("a2"),
    ]);
    session.chat.messages = [userMessage("u1"), completedAssistant("a1", "First reply")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a1", "uB2", "a2"]);
    expect(textOf(session.chat.messages[1] as AgentUIMessage)).toEqual(["First reply"]);
    expect(textOf(session.chat.messages[3] as AgentUIMessage)).toEqual(["Second reply"]);
  });

  it("re-seeds an own stream on re-attach after a drop so replay does not double parts", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSeededSession(() => [userMessage("u1"), placeholder("a2")]);
    session.chat.messages = [userMessage("u1"), partialAssistant("a2", "Sec")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1] as AgentUIMessage)).toEqual(["Second reply"]);
  });

  it("does not reseed while waiting for its own stream", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSeededSession(() => []);
    session.chat.messages = [userMessage("u1"), placeholder("a2")];

    session.handleGenerationQueued();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1] as AgentUIMessage)).toEqual(["Second reply"]);
  });

  it("keeps chat messages when the Zero seed is unavailable", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSeededSession(() => undefined);
    session.chat.messages = [userMessage("u1")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1] as AgentUIMessage)).toEqual(["Second reply"]);
  });
});
