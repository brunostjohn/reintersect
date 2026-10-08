import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentErrorKind } from "@reintersect/database/agentFixtures";
import type { AgentChat } from "$lib/components/agents/live";
import { agentErrorData } from "@reintersect/database/agentFixtures";
import { GenericError } from "@reintersect/effect/errors";
import { Exit } from "effect";
import { assert, describe, expect, it, vi } from "vitest";
import { useTurnRewrite } from "./useTurnRewrite.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_request: unknown) => ({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  })),
  resetAgentSession: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => undefined }));
vi.mock("./agentSessionReset", () => ({ resetAgentSession: mocks.resetAgentSession }));
vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: {
      regenerateAssistantMessage: (args: unknown) => ({ name: "regenerate", args }),
      editUserMessage: (args: unknown) => ({ name: "edit", args }),
      continueGeneration: (args: unknown) => ({ name: "continue", args }),
    },
  },
}));
vi.mock("@reintersect/zero-svelte", () => ({ useZero: () => ({ mutate: mocks.mutate }) }));

const PROMPT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ask" }] }],
};

const EDITED = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Ask again" }] }],
};

interface ChatCall {
  messages: AgentUIMessage[];
}

interface RootEventFixture {
  id: string;
  userMessage?: { id: string; content: unknown };
  assistantMessage?: { id: string };
}

interface CreateRewriteOptions {
  readonly regenerateSupported?: boolean;
}

const makeChat = () => {
  const calls: ChatCall[] = [];
  const chat = {
    messages: [] as AgentUIMessage[],
    regenerate: vi.fn((_options: unknown) => {
      calls.push({ messages: chat.messages });
      return Promise.resolve();
    }),
    sendMessage: vi.fn((_message: unknown, _options: unknown) => {
      calls.push({ messages: chat.messages });
      return Promise.resolve();
    }),
  };

  return { calls, chat };
};

const createRewrite = (
  rootEvents: readonly RootEventFixture[],
  { regenerateSupported = true }: CreateRewriteOptions = {},
) => {
  const { calls, chat } = makeChat();
  const inputs = {
    chat: chat as unknown as AgentChat,
    conversationId: "conversation-a",
    regenerateSupported,
    latestTurnCompacted: false,
    turnSettled: true,
    rootEvents,
    onGenerationQueued: vi.fn(),
    onGenerationRejected: vi.fn(),
  };
  const holder: { rewrite?: ReturnType<typeof useTurnRewrite> } = {};
  const cleanup = $effect.root(() => {
    holder.rewrite = useTurnRewrite(() => inputs);
  });
  const { rewrite } = holder;
  assert(rewrite);

  return { calls, chat, cleanup, inputs, rewrite };
};

describe("useTurnRewrite", () => {
  it("regenerates from skeletons ending in the prompt that asked, carried as plain content", async () => {
    const prompt = $state(structuredClone(PROMPT));
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
      { id: "user-event-1", userMessage: { id: "user-1", content: prompt } },
      { id: "assistant-event-1", assistantMessage: { id: "assistant-1" } },
    ]);

    await rewrite.regenerate("assistant-1");

    expect(chat.messages).toStrictEqual([
      { id: "user-0", role: "user", parts: [] },
      { id: "assistant-0", role: "assistant", parts: [] },
      { id: "user-1", role: "user", parts: [{ type: "data-userContent", data: PROMPT }] },
      { id: "assistant-1", role: "assistant", parts: [] },
    ]);
    expect(() => structuredClone(chat.messages)).not.toThrow();
    expect(chat.regenerate).toHaveBeenCalledWith({
      messageId: "assistant-1",
      body: {
        streamId: expect.any(String),
        assistantMessageId: expect.any(String),
        eventId: "user-event-1",
      },
    });

    cleanup();
  });

  it("does nothing to regenerate without a prompt to answer", async () => {
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
    ]);

    await rewrite.regenerate("assistant-0");

    expect(chat.regenerate).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    cleanup();
  });

  it("resends an edited prompt against skeletons of the root messages", async () => {
    const edited = $state(structuredClone(EDITED));
    const { calls, chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
    ]);
    const onApplied = vi.fn();

    expect(
      await rewrite.resendEditedMessage({ content: edited, userMessageId: "user-0", onApplied }),
    ).toBe(true);

    expect(onApplied).toHaveBeenCalledOnce();

    expect(calls[0]?.messages).toStrictEqual([
      { id: "user-0", role: "user", parts: [] },
      { id: "assistant-0", role: "assistant", parts: [] },
    ]);
    expect(chat.sendMessage).toHaveBeenCalledWith(
      { messageId: "user-0", role: "user", parts: [{ type: "data-userContent", data: EDITED }] },
      {
        body: {
          streamId: expect.any(String),
          assistantMessageId: expect.any(String),
          eventId: "user-event-0",
        },
      },
    );

    const [[sent]] = chat.sendMessage.mock.calls as unknown as [[AgentUIMessage]];

    expect(() => structuredClone(sent)).not.toThrow();

    cleanup();
  });

  it("hands the edit back as applied while the reply it asked for is still streaming", async () => {
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
      { id: "assistant-event-0", assistantMessage: { id: "assistant-0" } },
    ]);
    const stream = Promise.withResolvers<void>();
    const applied = Promise.withResolvers<void>();

    chat.sendMessage.mockImplementationOnce(() => stream.promise);

    const resent = rewrite.resendEditedMessage({
      content: EDITED,
      userMessageId: "user-0",
      onApplied: applied.resolve,
    });

    await applied.promise;
    await vi.waitFor(() => expect(chat.sendMessage).toHaveBeenCalledOnce());

    expect(rewrite.canRewrite).toBe(false);

    stream.resolve();

    expect(await resent).toBe(true);
    expect(rewrite.canRewrite).toBe(true);

    cleanup();
  });

  it("leaves the edit unapplied and says so when it is rejected locally", async () => {
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
    ]);
    const onApplied = vi.fn();

    mocks.mutate.mockImplementationOnce(() => ({
      client: Promise.resolve({ type: "error", error: new Error("generation running") }),
      server: Promise.resolve({ type: "error", error: new Error("generation running") }),
    }));

    expect(
      await rewrite.resendEditedMessage({ content: EDITED, userMessageId: "user-0", onApplied }),
    ).toBe(false);

    expect(onApplied).not.toHaveBeenCalled();
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Couldn't save your edit. Try again in a moment.",
    );
    expect(rewrite.canRewrite).toBe(true);

    cleanup();
  });

  it("sends nothing and says so when the server rejects an edit that already applied", async () => {
    const { chat, cleanup, rewrite } = createRewrite([
      { id: "user-event-0", userMessage: { id: "user-0", content: PROMPT } },
    ]);
    const onApplied = vi.fn();

    mocks.mutate.mockImplementationOnce(() => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.reject(new Error("offline")),
    }));

    expect(
      await rewrite.resendEditedMessage({ content: EDITED, userMessageId: "user-0", onApplied }),
    ).toBe(false);

    expect(onApplied).toHaveBeenCalledOnce();
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Couldn't save your edit. Try again in a moment.",
    );
    expect(rewrite.canRewrite).toBe(true);

    cleanup();
  });

  it.each<[boolean, AgentErrorKind, "regenerate" | "continue"]>([
    [true, "provider-declined", "regenerate"],
    [true, "provider-overloaded", "continue"],
    [false, "provider-declined", "continue"],
    [false, "provider-overloaded", "continue"],
  ])(
    "with regenerate supported %s, retries a %s failure by %s",
    async (regenerateSupported, kind, route) => {
      const { cleanup, rewrite } = createRewrite([], { regenerateSupported });
      const regenerate = vi.spyOn(rewrite, "regenerate").mockResolvedValue(undefined);
      const continueReply = vi.spyOn(rewrite, "continueReply").mockResolvedValue(undefined);

      await rewrite.retryReply("assistant-1", agentErrorData({ kind, phase: "failed" }));

      expect(regenerate).toHaveBeenCalledTimes(route === "regenerate" ? 1 : 0);
      expect(continueReply).toHaveBeenCalledTimes(route === "continue" ? 1 : 0);
      expect([...regenerate.mock.calls, ...continueReply.mock.calls]).toStrictEqual([
        ["assistant-1"],
      ]);

      cleanup();
    },
  );

  it("starts a fresh session and then continues the reply when the session was lost", async () => {
    const { cleanup, inputs, rewrite } = createRewrite([], { regenerateSupported: false });
    const order: string[] = [];

    mocks.resetAgentSession.mockImplementationOnce(() => {
      order.push("reset");

      return Promise.resolve(Exit.void);
    });
    mocks.mutate.mockImplementationOnce((mutation) => {
      order.push((mutation as { name: string }).name);

      return {
        client: Promise.resolve({ type: "success" }),
        server: Promise.resolve({ type: "success" }),
      };
    });

    await rewrite.retryReply(
      "assistant-1",
      agentErrorData({ kind: "session-unrecoverable", phase: "failed" }),
    );

    expect(order).toStrictEqual(["reset", "continue"]);
    expect(mocks.resetAgentSession).toHaveBeenCalledWith("conversation-a");
    expect(mocks.mutate).toHaveBeenCalledWith({
      name: "continue",
      args: expect.objectContaining({
        conversationId: "conversation-a",
        assistantMessageId: "assistant-1",
      }),
    });
    expect(inputs.onGenerationQueued).toHaveBeenCalledOnce();
    expect(rewrite.canRewrite).toBe(true);

    cleanup();
  });

  it("keeps the reply as it is and says so when the fresh session could not be started", async () => {
    const { cleanup, inputs, rewrite } = createRewrite([], { regenerateSupported: false });

    mocks.resetAgentSession.mockResolvedValueOnce(
      Exit.fail(new GenericError({ message: "A reply is still running." })),
    );

    await rewrite.retryReply(
      "assistant-1",
      agentErrorData({ kind: "session-unrecoverable", phase: "failed" }),
    );

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Couldn't start a fresh session. Try again in a moment.",
    );
    expect(inputs.onGenerationQueued).not.toHaveBeenCalled();
    expect(rewrite.canRewrite).toBe(true);

    cleanup();
  });
});
