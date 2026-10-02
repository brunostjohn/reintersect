import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { UIMessageChunk } from "ai";
import type { ResumeTarget } from "./types";
import { captureException } from "@sentry/sveltekit";
import { Predicate } from "effect";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationSession, type ConversationSessionDeps } from "./conversationSession.svelte";
import { ConversationTransport } from "./conversationTransport";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

interface PendingRequest {
  url: string;
  method: string | undefined;
  signal: AbortSignal;
  respond: () => void;
  write: (chunk: UIMessageChunk) => void;
  finish: () => void;
}

const requests: PendingRequest[] = [];
const sessions: ConversationSession[] = [];
const deps: ConversationSessionDeps = {
  modelId: () => "model-a",
  modelVendor: () => "AnthropicClaudeCode",
  modelReasoningEffort: () => undefined,
  analyticsSessionId: () => undefined,
  ongoingStreamId: () => "stream-a",
  resumeSeed: () => undefined,
  resumeTarget: () => undefined,
  trailingReplyLanded: () => false,
  continueReply: () => {},
};

const ANSWER_FROM_START: ResumeTarget = {
  messageId: "answer",
  persisted: {
    parentEvent: { id: "answer-event", sortPath: "0002" },
    persistedSteps: 0,
    persistedParts: 0,
    lastSegment: null,
    chainCount: 0,
    fileChangeFingerprints: [],
  },
};

const session = (
  overrides: Partial<ConversationSessionDeps> = {},
  id = "transport-conversation",
) => {
  const value = new ConversationSession({
    id,
    resetToken: 0,
    seedMessages: [],
    deps: { ...deps, ...overrides },
  });
  sessions.push(value);
  return value;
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

const respondWithStep = (request: PendingRequest, text: string) => {
  request.respond();
  request.write({ type: "start", messageId: "answer" });
  request.write({ type: "start-step" });
  request.write({ type: "text-start", id: "text" });
  request.write({ type: "text-delta", id: "text", delta: text });
};

const field = (value: unknown, key: string) => (Predicate.isRecord(value) ? value[key] : undefined);

const liveText = (value: ConversationSession) =>
  field(
    value.live.liveRows("answer").find(({ assistantSegment }) => assistantSegment.kind === "text")
      ?.assistantSegment.part,
    "text",
  );

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) =>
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
            url: String(input),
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

  it("keeps the accepted live tail across disposal and stale replay until the new reader catches up", async () => {
    const first = session({ resumeTarget: () => ANSWER_FROM_START }, "transport-tail");
    first.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const [request] = requests;
    assert(request);
    expect(request.url).toMatch(/\/chat\/stream\/transport-tail\?message=answer&step=0$/);
    respondWithStep(request, "Already received");
    await vi.waitFor(() => expect(liveText(first)).toBe("Already received"));

    first.dispose();
    await vi.waitFor(() => expect(first.isAttachedToStream).toBe(false));
    expect(request.signal.aborted).toBe(true);
    expect(content(first)).toBe("Already received");

    const second = session(
      {
        resumeSeed: () => [{ id: "answer", role: "assistant", parts: [] }] as AgentUIMessage[],
        resumeTarget: () => ANSWER_FROM_START,
      },
      "transport-tail",
    );
    expect(second.live).toBe(first.live);
    second.attachToStream();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    const [, resumed] = requests;
    assert(resumed);
    expect(resumed.signal.aborted).toBe(false);
    expect(resumed.url).toMatch(/\?message=answer&step=0$/);
    expect(liveText(second)).toBe("Already received");
    respondWithStep(resumed, "Already");
    await vi.waitFor(() => expect(content(second)).toBe("Already"));
    second.live.flush(second.chat.messages);
    expect(liveText(second)).toBe("Already received");

    resumed.write({ type: "text-delta", id: "text", delta: " received and completed" });
    await vi.waitFor(() => expect(liveText(second)).toBe("Already received and completed"));
    resumed.write({ type: "text-end", id: "text" });
    resumed.write({ type: "finish-step" });
    resumed.write({ type: "finish" });
    resumed.finish();
    await vi.waitFor(() => expect(second.isAttachedToStream).toBe(false));
    expect(content(second)).toBe("Already received and completed");
    expect(liveText(second)).toBe("Already received and completed");
    expect(second.chat.messages).toHaveLength(1);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("asks the sending tab's attach to wait for its own stream without step params", async () => {
    const value = session({ resumeTarget: () => ANSWER_FROM_START });
    value.handleGenerationQueued();
    await vi.waitFor(() => expect(requests).toHaveLength(1));

    expect(requests[0]?.url).toMatch(/\/chat\/stream\/transport-conversation\?wait=1$/);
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
