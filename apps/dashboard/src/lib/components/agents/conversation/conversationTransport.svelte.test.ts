import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { UIMessageChunk } from "ai";
import { captureException } from "@sentry/sveltekit";
import { flushSync } from "svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { streamTailCache, useStreamTailRecorder } from "$lib/components/agents/stream";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";
import { ConversationTransport } from "./conversationTransport";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

interface PendingRequest {
  method: string | undefined;
  signal: AbortSignal;
  respond: () => void;
  write: (chunk: UIMessageChunk) => void;
  finish: () => void;
}

const requests: PendingRequest[] = [];
const sessions: ConversationSession[] = [];
const cleanups: (() => void)[] = [];
const deps: ConversationSessionDeps = {
  modelId: () => "model-a",
  modelVendor: () => "AnthropicClaudeCode",
  modelReasoningEffort: () => undefined,
  analyticsSessionId: () => undefined,
  ongoingStreamId: () => "stream-a",
  resumeSeed: () => undefined,
  trailingReplyLanded: () => false,
  regenerateReply: () => {},
};

const session = (overrides: Partial<ConversationSessionDeps> = {}) => {
  const value = new ConversationSession({
    id: "transport-conversation",
    resetToken: 0,
    seedMessages: [],
    deps: { ...deps, ...overrides },
  });
  sessions.push(value);
  return value;
};

const recordTail = (value: ConversationSession) => {
  cleanups.push(
    $effect.root(() => {
      useStreamTailRecorder(() => ({
        conversationId: value.chat.id,
        streamId: "stream-a",
        chat: value.chat,
      }));
    }),
  );
};

const content = (value: ConversationSession) =>
  value.chat.messages
    .at(-1)
    ?.parts.flatMap((part) => (part.type === "text" ? part.text : []))
    .join("");

const respondWithText = (request: PendingRequest, text: string) => {
  request.respond();
  request.write({ type: "start", messageId: "answer" });
  request.write({ type: "text-start", id: "text" });
  request.write({ type: "text-delta", id: "text", delta: text });
};

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          const signal = init?.signal;
          if (signal == null) throw new Error("Transport did not provide an abort signal");

          const body: { controller?: ReadableStreamDefaultController<Uint8Array> } = {};
          const abort = () => {
            const error = new DOMException("The operation was aborted", "AbortError");
            if (body.controller) body.controller.error(error);
            else reject(error);
          };
          signal.addEventListener("abort", abort, { once: true });
          requests.push({
            method: init?.method,
            signal,
            respond: () =>
              resolve(
                new Response(
                  new ReadableStream<Uint8Array>({
                    start(controller) {
                      body.controller = controller;
                    },
                  }),
                  { headers: { "content-type": "text/event-stream" } },
                ),
              ),
            write: (chunk) =>
              body.controller?.enqueue(
                new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`),
              ),
            finish: () => {
              signal.removeEventListener("abort", abort);
              body.controller?.close();
            },
          });
          if (signal.aborted) abort();
        }),
    ),
  );
});

afterEach(() => {
  for (const value of sessions.splice(0)) value.dispose();
  for (const cleanup of cleanups.splice(0)) cleanup();
  streamTailCache.drop("transport-conversation");
  vi.unstubAllGlobals();
});

describe("session transport lifetime", () => {
  it("aborts a resumed GET before headers without reporting an error or stopping generation", async () => {
    const value = session();
    value.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    value.dispose();
    await vi.waitFor(() => expect(value.isAttachedToStream).toBe(false));

    expect(requests[0]?.signal.aborted).toBe(true);
    expect(requests.map(({ method }) => method)).toEqual(["GET"]);
    expect(value.chat.status).toBe("ready");
    expect(value.chat.error).toBeUndefined();
    expect(captureException).not.toHaveBeenCalled();
    value.retryTransport();
    value.attachToStream();
    expect(requests).toHaveLength(1);
  });

  it("preserves the accepted tail across disposal and stale replay until the new reader catches up", async () => {
    const first = session();
    recordTail(first);
    first.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const [request] = requests;
    assert(request);
    respondWithText(request, "Already received");
    await vi.waitFor(() => expect(content(first)).toBe("Already received"));
    flushSync();
    const cached = streamTailCache.read(first.chat.id, "stream-a");
    expect(cached).toBe(first.chat.messages.at(-1));

    first.dispose();
    await vi.waitFor(() => expect(first.isAttachedToStream).toBe(false));
    expect(request.signal.aborted).toBe(true);
    expect(content(first)).toBe("Already received");
    expect(streamTailCache.read(first.chat.id, "stream-a")).toBe(cached);

    const second = session({
      resumeSeed: () => [{ id: "answer", role: "assistant", parts: [] }] as AgentUIMessage[],
    });
    recordTail(second);
    second.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    const [, resumed] = requests;
    assert(resumed);
    expect(resumed.signal.aborted).toBe(false);
    respondWithText(resumed, "Already");
    await vi.waitFor(() => expect(content(second)).toBe("Already"));
    flushSync();
    expect(streamTailCache.read(second.chat.id, "stream-a")).toBe(cached);
    expect(streamTailCache.read(second.chat.id, "stream-a")?.parts).toMatchObject([
      { type: "text", text: "Already received" },
    ]);

    resumed.write({ type: "text-delta", id: "text", delta: " received and completed" });
    await vi.waitFor(() => expect(content(second)).toBe("Already received and completed"));
    flushSync();
    expect(streamTailCache.read(second.chat.id, "stream-a")).toBe(second.chat.messages.at(-1));
    resumed.write({ type: "text-end", id: "text" });
    await vi.waitFor(() =>
      expect(streamTailCache.read(second.chat.id, "stream-a")?.parts).toMatchObject([
        { type: "text", text: "Already received and completed", state: "done" },
      ]),
    );
    expect(streamTailCache.read(second.chat.id, "stream-a")).toBe(second.chat.messages.at(-1));
    resumed.write({ type: "finish" });
    resumed.finish();
    await vi.waitFor(() => expect(second.isAttachedToStream).toBe(false));
    expect(content(second)).toBe("Already received and completed");
    expect(second.chat.messages).toHaveLength(1);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("retains the latest SDK message reference through successive reasoning and text chunks", async () => {
    const warnings = vi.spyOn(console, "warn");
    cleanups.push(() => warnings.mockRestore());
    const value = session();
    recordTail(value);
    value.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const [request] = requests;
    assert(request);
    request.respond();
    request.write({ type: "start", messageId: "answer" });
    request.write({ type: "reasoning-start", id: "reasoning" });
    request.write({ type: "reasoning-delta", id: "reasoning", delta: "First" });
    await vi.waitFor(() =>
      expect(streamTailCache.read(value.chat.id, "stream-a")?.parts).toMatchObject([
        { type: "reasoning", text: "First", state: "streaming" },
      ]),
    );
    expect(streamTailCache.read(value.chat.id, "stream-a")).toBe(value.chat.messages.at(-1));

    const firstReasoning = streamTailCache.read(value.chat.id, "stream-a");
    request.write({ type: "reasoning-delta", id: "reasoning", delta: " and second" });
    request.write({ type: "reasoning-end", id: "reasoning" });
    await vi.waitFor(() =>
      expect(streamTailCache.read(value.chat.id, "stream-a")?.parts).toMatchObject([
        { type: "reasoning", text: "First and second", state: "done" },
      ]),
    );
    expect(streamTailCache.read(value.chat.id, "stream-a")).toBe(value.chat.messages.at(-1));

    expect(streamTailCache.read(value.chat.id, "stream-a")).not.toBe(firstReasoning);
    request.write({ type: "text-start", id: "text" });
    request.write({ type: "text-delta", id: "text", delta: "Hello" });
    await vi.waitFor(() =>
      expect(streamTailCache.read(value.chat.id, "stream-a")?.parts).toMatchObject([
        { type: "reasoning", text: "First and second", state: "done" },
        { type: "text", text: "Hello", state: "streaming" },
      ]),
    );
    expect(streamTailCache.read(value.chat.id, "stream-a")).toBe(value.chat.messages.at(-1));

    const firstText = streamTailCache.read(value.chat.id, "stream-a");
    request.write({ type: "text-delta", id: "text", delta: " world" });
    request.write({ type: "text-end", id: "text" });
    await vi.waitFor(() =>
      expect(streamTailCache.read(value.chat.id, "stream-a")?.parts).toMatchObject([
        { type: "reasoning", text: "First and second", state: "done" },
        { type: "text", text: "Hello world", state: "done" },
      ]),
    );
    expect(streamTailCache.read(value.chat.id, "stream-a")).toBe(value.chat.messages.at(-1));
    expect(streamTailCache.read(value.chat.id, "stream-a")).not.toBe(firstText);
    expect(warnings.mock.calls.flat().join("\n")).not.toContain("state_proxy_equality_mismatch");
  });

  it("publishes equal-progress tool output, metadata, and data replacements by reference", async () => {
    const value = session();
    recordTail(value);
    value.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const [request] = requests;
    assert(request);
    request.respond();
    request.write({ type: "start", messageId: "answer" });
    request.write({
      type: "tool-input-available",
      toolCallId: "tool-1",
      toolName: "fixtureTool",
      input: {},
      dynamic: true,
    });
    request.write({
      type: "tool-output-available",
      toolCallId: "tool-1",
      output: { text: "Draft" },
      preliminary: true,
      dynamic: true,
    });
    request.write({ type: "message-metadata", messageMetadata: { traceId: "trace-first" } });
    request.write({
      type: "data-userContent",
      id: "content-1",
      data: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Draft" }] }],
      },
    });
    await vi.waitFor(() => {
      const cached = streamTailCache.read(value.chat.id, "stream-a");
      expect(cached?.metadata?.traceId).toBe("trace-first");
      expect(cached?.parts).toMatchObject([
        {
          type: "dynamic-tool",
          state: "output-available",
          preliminary: true,
          output: { text: "Draft" },
        },
        { type: "data-userContent", data: { content: [{ content: [{ text: "Draft" }] }] } },
      ]);
      expect(cached).toBe(value.chat.messages.at(-1));
    });

    const preliminary = streamTailCache.read(value.chat.id, "stream-a");
    request.write({
      type: "tool-output-available",
      toolCallId: "tool-1",
      output: { text: "Final" },
      preliminary: false,
      dynamic: true,
    });
    await vi.waitFor(() => {
      const cached = streamTailCache.read(value.chat.id, "stream-a");
      expect(cached?.parts[0]).toMatchObject({ preliminary: false, output: { text: "Final" } });
      expect(cached).not.toBe(preliminary);
      expect(cached?.parts).toHaveLength(2);
      expect(cached).toBe(value.chat.messages.at(-1));
    });

    const beforeMetadata = streamTailCache.read(value.chat.id, "stream-a");
    request.write({ type: "message-metadata", messageMetadata: { traceId: "trace-final" } });
    await vi.waitFor(() => {
      const cached = streamTailCache.read(value.chat.id, "stream-a");
      expect(cached?.metadata?.traceId).toBe("trace-final");
      expect(cached).not.toBe(beforeMetadata);
      expect(cached).toBe(value.chat.messages.at(-1));
    });

    const beforeData = streamTailCache.read(value.chat.id, "stream-a");
    request.write({
      type: "data-userContent",
      id: "content-1",
      data: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Final" }] }],
      },
    });
    await vi.waitFor(() => {
      const cached = streamTailCache.read(value.chat.id, "stream-a");
      expect(cached).not.toBe(beforeData);
      expect(cached?.parts[1]).toMatchObject({
        type: "data-userContent",
        data: { content: [{ content: [{ text: "Final" }] }] },
      });
      expect(cached?.parts).toHaveLength(2);
      expect(cached).toBe(value.chat.messages.at(-1));
    });
  });

  it.each(["headers", "body"] as const)("aborts a send waiting for %s", async (phase) => {
    const value = session();
    const sent = value.chat.sendMessage({ text: "Send a message" });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const [request] = requests;
    assert(request);
    if (phase === "body") {
      respondWithText(request, "Partial answer");
      await vi.waitFor(() => expect(content(value)).toBe("Partial answer"));
    }
    value.dispose();
    await sent;
    expect(request.method).toBe("POST");
    expect(request.signal.aborted).toBe(true);
    expect(value.chat.status).toBe("ready");
    expect(captureException).not.toHaveBeenCalled();
  });

  it("keeps SDK send cancellation connected to the fetch signal", async () => {
    const value = session();
    const sent = value.chat.sendMessage({ text: "Send a message" });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await value.chat.stop();
    await sent;
    expect(requests[0]?.signal.aborted).toBe(true);
  });

  it.each(["headers", "body"] as const)(
    "can stop a resume during %s and attach again",
    async (phase) => {
      const value = session();
      value.attachToStream();
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      if (phase === "body") {
        const [request] = requests;
        assert(request);
        respondWithText(request, "Partial response");
        await vi.waitFor(() => expect(content(value)).toBe("Partial response"));
      }
      await value.stopReading();
      await vi.waitFor(() => expect(value.isAttachedToStream).toBe(false));
      value.attachToStream();
      await vi.waitFor(() => expect(requests).toHaveLength(2));
      expect(requests[0]?.signal.aborted).toBe(true);
      expect(requests[1]?.signal.aborted).toBe(false);
      expect(value.chat.error).toBeUndefined();
      expect(captureException).not.toHaveBeenCalled();
    },
  );

  it("can send another message after stopping the previous request", async () => {
    const value = session();
    const first = value.chat.sendMessage({ text: "First message" });
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await value.stopReading();
    await first;

    const second = value.chat.sendMessage({ text: "Second message" });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    const [, request] = requests;
    assert(request);
    expect(request.signal.aborted).toBe(false);
    respondWithText(request, "Second response");
    request.write({ type: "text-end", id: "text" });
    request.write({ type: "finish" });
    request.finish();
    await second;
    expect(content(value)).toBe("Second response");
    expect(value.chat.status).toBe("ready");
  });

  it("cancels a resume stopped while SDK request preparation is still pending", async () => {
    const prepared = Promise.withResolvers<{ api: string }>();
    const transport = new ConversationTransport({
      prepareReconnectToStreamRequest: () => prepared.promise,
    });
    const resumed = transport.reconnectToStream({ chatId: "a" });
    transport.stop();
    prepared.resolve({ api: "/chat/stream/a" });
    await expect(resumed).resolves.toBeNull();
    expect(requests[0]?.signal.aborted).toBe(true);
    transport.dispose();
  });

  it("does not hide a genuine preparation failure that races with disposal", async () => {
    const prepared = Promise.withResolvers<{ api: string }>();
    const transport = new ConversationTransport({
      prepareReconnectToStreamRequest: () => prepared.promise,
    });
    const resumed = transport.reconnectToStream({ chatId: "a" });
    const error = new Error("Invalid request preparation");
    transport.dispose();
    prepared.reject(error);
    await expect(resumed).rejects.toBe(error);
  });

  it("still reports genuine reconnect failures", async () => {
    const error = new TypeError("fetch failed");
    vi.mocked(fetch).mockRejectedValueOnce(error);
    const value = session();
    value.attachToStream();
    await vi.waitFor(() => expect(value.isAttachedToStream).toBe(false));
    expect(value.chat.error).toBe(error);
    expect(captureException).toHaveBeenCalledWith(error);
  });
});
