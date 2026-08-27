import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { describe, expect, it, vi } from "vitest";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

const deps: ConversationSessionDeps = {
  modelId: () => "model-a",
  modelVendor: () => "AnthropicClaudeCode",
  modelReasoningEffort: () => undefined,
};

const userMessage = (id: string) => ({ id, role: "user", parts: [] }) as unknown as AgentUIMessage;

const assistantMessage = (id: string) =>
  ({ id, role: "assistant", parts: [] }) as unknown as AgentUIMessage;

const makeSession = (id?: string, resetToken = 0, seedMessages: AgentUIMessage[] = []) =>
  new ConversationSession({ id, resetToken, seedMessages, deps });

const settleMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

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

  it("retryTransport regenerates on a trailing assistant message and reattaches otherwise", () => {
    const session = makeSession("convo-a");
    session.chat.resumeStream = vi.fn(async () => {});
    session.chat.regenerate = vi.fn(async () => {});
    session.reconnects = { streamId: "s1", attempts: 4 };

    session.chat.messages = [userMessage("m1"), assistantMessage("m2")];
    session.retryTransport();
    expect(session.chat.regenerate).toHaveBeenCalledTimes(1);
    expect(session.chat.resumeStream).not.toHaveBeenCalled();
    expect(session.reconnects).toEqual({ streamId: "", attempts: 0 });

    session.chat.messages = [userMessage("m1")];
    session.retryTransport();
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
