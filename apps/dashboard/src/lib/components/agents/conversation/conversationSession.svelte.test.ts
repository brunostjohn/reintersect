import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { UIMessageChunk } from "ai";
import type { ResumeTarget } from "./types";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";
import { describe, expect, it, vi } from "vitest";
import { LiveChatState } from "$lib/components/agents/live/liveChatState.svelte";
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
  resumeTarget: () => undefined,
  ongoingStreamId: () => null,
  trailingReplyLanded: () => false,
  continueReply: () => {},
};

interface SendRequestOptions {
  prepareSendMessagesRequest: (input: {
    id: string;
    messages: AgentUIMessage[];
    body?: Record<string, unknown>;
  }) => { body: Record<string, unknown> };
  prepareReconnectToStreamRequest: (input: { id: string }) => { api: string };
}

const skeleton = (id: string, role: "user" | "assistant") =>
  ({ id, role, parts: [] }) as AgentUIMessage;

const userMessage = (id: string) => skeleton(id, "user");

const assistantMessage = (id: string) => skeleton(id, "assistant");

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

const resumeTarget = (messageId: string, persistedSteps: number): ResumeTarget => ({
  messageId,
  persisted: {
    parentEvent: { id: `${messageId}-event`, sortPath: "0002" },
    persistedSteps,
    persistedParts: persistedSteps * 2,
    lastSegment: null,
    chainCount: 0,
    fileChangeFingerprints: [],
  },
});

const textOf = (message: AgentUIMessage | undefined) =>
  message?.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])) ?? [];

const idsOf = (session: ConversationSession) => session.chat.messages.map(({ id }) => id);

const makeSession = (id?: string, resetToken = 0, seedMessages: AgentUIMessage[] = []) =>
  new ConversationSession({ id, resetToken, seedMessages, deps });

const makeSessionWith = (overrides: Partial<ConversationSessionDeps>, id = "convo-a") =>
  new ConversationSession({
    id,
    resetToken: 0,
    seedMessages: [],
    deps: { ...deps, ...overrides },
  });

const settleMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

const settled = (session: ConversationSession) =>
  vi.waitFor(() => expect(session.isAttachedToStream).toBe(false));

const resumeUrl = (session: ConversationSession) =>
  (replay.transportOptions as SendRequestOptions).prepareReconnectToStreamRequest({
    id: session.chat.id,
  }).api;

describe("ConversationSession", () => {
  it("mints a chat id when constructed without one and adopts a given id", () => {
    const minted = makeSession();
    const explicit = makeSession("convo-a");

    expect(minted.chat.id.length).toBeGreaterThan(0);
    expect(minted.routeId).toBeUndefined();
    expect(minted.live.conversationId).toBe(minted.chat.id);
    expect(explicit.chat.id).toBe("convo-a");
    expect(explicit.routeId).toBe("convo-a");
    expect(explicit.live.conversationId).toBe("convo-a");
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

  it("dispose releases its live turns so they stop holding the chat's messages", () => {
    const session = makeSession("convo-release");
    session.chat.stop = vi.fn(async () => {});
    const release = vi.spyOn(session.live, "release");

    session.dispose();
    session.dispose();

    expect(release).toHaveBeenCalledTimes(1);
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

  it("retryTransport continues a dead trailing reply through the rewrite path and reattaches otherwise", () => {
    const continueReply = vi.fn();
    const session = makeSessionWith({ continueReply });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.reconnects = { streamId: "s1", attempts: 4 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(continueReply).toHaveBeenCalledExactlyOnceWith("m2");
    expect(session.chat.regenerate).not.toHaveBeenCalled();
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.reconnects).toEqual({ streamId: "", attempts: 0 });

    session.chat.messages = [userMessage("m1")];
    session.retryTransport();
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);
    expect(continueReply).toHaveBeenCalledTimes(1);
  });

  it("retryTransport only clears the error when the trailing reply already landed", () => {
    const continueReply = vi.fn();
    const session = makeSessionWith({ continueReply, trailingReplyLanded: () => true });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.clearError = vi.fn();
    session.reconnects = { streamId: "s1", attempts: 4 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(session.chat.clearError).toHaveBeenCalledTimes(1);
    expect(continueReply).not.toHaveBeenCalled();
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

  it("sends only the last message with the model selection and analytics session id", async () => {
    const session = makeSession("convo-a");
    await session.chat.sendMessage({ text: "hello" });

    const { prepareSendMessagesRequest } = replay.transportOptions as SendRequestOptions;
    const request = prepareSendMessagesRequest({
      id: "convo-a",
      messages: [assistantMessage("a0"), userMessage("m1")],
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

  it("retryTransport resumes a still-live stream instead of continuing", () => {
    const continueReply = vi.fn();
    const session = makeSessionWith({ ongoingStreamId: () => "stream-1", continueReply });
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.reconnects = { streamId: "stream-1", attempts: 8 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(session.chat.resumeStream).toHaveBeenCalledTimes(1);
    expect(session.chat.regenerate).not.toHaveBeenCalled();
    expect(continueReply).not.toHaveBeenCalled();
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

describe("resume params", () => {
  it("resumes from the latest persisted step and records that state before resuming", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith({ resumeTarget: () => resumeTarget("a2", 3) }, "convo-resume");
    const setPersisted = vi.spyOn(session.live, "setPersisted");
    const resumeStream = vi.spyOn(session.chat, "resumeStream");

    session.attachToStream();
    await settled(session);

    expect(setPersisted).toHaveBeenCalledExactlyOnceWith("a2", resumeTarget("a2", 3).persisted);
    expect(resumeStream).toHaveBeenCalledOnce();
    expect(setPersisted.mock.invocationCallOrder[0]).toBeLessThan(
      resumeStream.mock.invocationCallOrder[0] ?? 0,
    );
    expect(resumeUrl(session)).toMatch(/\/chat\/stream\/convo-resume\?message=a2&step=3$/);
  });

  it("gives the sending tab the full stream behind a wait instead of step params", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const resumeTargetDep = vi.fn(() => resumeTarget("a2", 3));
    const session = makeSessionWith({ resumeTarget: resumeTargetDep }, "convo-own");
    const setPersisted = vi.spyOn(session.live, "setPersisted");

    session.handleGenerationQueued();
    await settled(session);

    expect(resumeUrl(session)).toMatch(/\/chat\/stream\/convo-own\?wait=1$/);
    expect(resumeTargetDep).not.toHaveBeenCalled();
    expect(setPersisted).not.toHaveBeenCalled();
  });

  it("resumes without params when no assistant message is persisted yet", async () => {
    replay.chunks = replayOf("a1", "First reply");
    const session = makeSessionWith({}, "convo-bare");

    session.attachToStream();
    await settled(session);

    expect(resumeUrl(session)).toMatch(/\/chat\/stream\/convo-bare$/);
  });

  it("forwards stream cursor data parts to the live turns", async () => {
    replay.chunks = [
      { type: "start", messageId: "a2" },
      {
        type: "data-streamCursor",
        transient: true,
        data: { messageId: "a2", step: 3, partIndex: 7 },
      },
      ...replayOf("a2", "Second reply").slice(1),
    ];
    const session = makeSessionWith({ resumeTarget: () => resumeTarget("a2", 3) }, "convo-cursor");
    const cursor = vi.spyOn(session.live, "cursor");

    session.attachToStream();
    await settled(session);

    expect(cursor).toHaveBeenCalledExactlyOnceWith({ messageId: "a2", step: 3, partIndex: 7 });
  });

  it("lands the resumed reply in the live turns by the time the chat settles", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith(
      { resumeSeed: () => [userMessage("u1")], resumeTarget: () => resumeTarget("a2", 0) },
      "convo-settled",
    );
    const flush = vi.spyOn(session.live, "flush");

    session.attachToStream();
    await settled(session);

    expect(session.chat.status).toBe("ready");
    expect(flush).toHaveBeenLastCalledWith(session.chat.messages, expect.any(LiveChatState));
    expect(new Set(flush.mock.calls.map(([, source]) => source)).size).toBe(1);
    expect(session.live.trailing).toStrictEqual({ id: "a2", role: "assistant" });
    expect(
      session.live.liveRows("a2").some(({ assistantSegment }) => assistantSegment.kind === "text"),
    ).toBe(true);
  });
});

describe("attachToStream seeding", () => {
  it("appends a resumed stream with a new message id after the seeded skeletons", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith(
      { resumeSeed: () => [userMessage("u1"), assistantMessage("a1")] },
      "convo-append",
    );

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a1", "a2"]);
    expect(textOf(session.chat.messages[1])).toEqual([]);
    expect(textOf(session.chat.messages[2])).toEqual(["Second reply"]);
  });

  it("seeds a foreign attach with skeletons so the stream replaces the trailing reply", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith(
      {
        resumeSeed: () => [
          userMessage("u1"),
          assistantMessage("a1"),
          userMessage("uB2"),
          assistantMessage("a2"),
        ],
      },
      "convo-foreign",
    );
    session.chat.messages = [userMessage("u1"), partialAssistant("a1", "First reply")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a1", "uB2", "a2"]);
    expect(session.chat.messages[1]?.parts).toEqual([]);
    expect(textOf(session.chat.messages[3])).toEqual(["Second reply"]);
    expect(() => structuredClone(session.chat.messages)).not.toThrow();
  });

  it("re-seeds an own stream on re-attach after a drop so replay does not double parts", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith(
      { resumeSeed: () => [userMessage("u1"), assistantMessage("a2")] },
      "convo-reseed",
    );
    session.chat.messages = [userMessage("u1"), partialAssistant("a2", "Sec")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1])).toEqual(["Second reply"]);
  });

  it("does not reseed while waiting for its own stream", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const resumeSeed = vi.fn(() => []);
    const session = makeSessionWith({ resumeSeed }, "convo-wait");
    session.chat.messages = [userMessage("u1"), placeholder("a2")];

    session.handleGenerationQueued();
    await settled(session);

    expect(resumeSeed).not.toHaveBeenCalled();
    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1])).toEqual(["Second reply"]);
  });

  it("keeps chat messages when the root rows are unavailable", async () => {
    replay.chunks = replayOf("a2", "Second reply");
    const session = makeSessionWith({ resumeSeed: () => undefined }, "convo-unseeded");
    session.chat.messages = [userMessage("u1")];

    session.attachToStream();
    await settled(session);

    expect(idsOf(session)).toEqual(["u1", "a2"]);
    expect(textOf(session.chat.messages[1])).toEqual(["Second reply"]);
  });
});
