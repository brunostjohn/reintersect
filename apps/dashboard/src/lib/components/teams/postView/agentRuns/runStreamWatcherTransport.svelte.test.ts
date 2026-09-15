import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { captureException } from "@sentry/sveltekit";
import { flushSync } from "svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { streamTailCache } from "$lib/components/agents/stream";
import {
  type RunStreamWatch,
  RunStreamWatcher,
  useRunStreamWatch,
} from "./runStreamWatcher.svelte";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

interface RequestControl {
  signal: AbortSignal;
  method: string | undefined;
  respond: (text: string) => void;
  finish: () => void;
}

const requests: RequestControl[] = [];
const cleanups = new Set<() => void>();
const textOf = (message: AgentUIMessage | undefined) =>
  message?.parts.flatMap((part) => (part.type === "text" ? part.text : [])).join("");

const mountWatch = () => {
  const holder: { watch?: RunStreamWatch } = {};
  const disposeRoot = $effect.root(() => {
    holder.watch = useRunStreamWatch({
      conversationId: () => "run-transport",
      ongoingStreamId: () => "stream-1",
      seed: () => undefined,
    });
  });
  const dispose = () => {
    disposeRoot();
    cleanups.delete(dispose);
  };
  cleanups.add(dispose);
  flushSync();
  assert(holder.watch);
  return { watch: holder.watch, dispose };
};

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          const signal = init?.signal;
          if (signal == null) throw new Error("Missing local stream abort signal");

          const body: { controller?: ReadableStreamDefaultController<Uint8Array> } = {};
          const abort = () => {
            const error = new DOMException("The operation was aborted", "AbortError");
            if (body.controller) body.controller.error(error);
            else reject(error);
          };
          const write = (chunk: object) =>
            body.controller?.enqueue(
              new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`),
            );
          signal.addEventListener("abort", abort, { once: true });
          requests.push({
            signal,
            method: init?.method,
            respond: (text) => {
              resolve(
                new Response(
                  new ReadableStream<Uint8Array>({
                    start(controller) {
                      body.controller = controller;
                    },
                  }),
                  { headers: { "content-type": "text/event-stream" } },
                ),
              );
              write({ type: "start", messageId: "run-answer" });
              write({ type: "text-start", id: "text" });
              write({ type: "text-delta", id: "text", delta: text });
            },
            finish: () => {
              write({ type: "text-end", id: "text" });
              write({ type: "finish" });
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
  for (const dispose of cleanups) dispose();
  cleanups.clear();
  streamTailCache.drop("run-transport");
  vi.unstubAllGlobals();
});

describe("run-card stream transport ownership", () => {
  it.each(["headers", "body"] as const)(
    "aborts its resumed GET on owner unmount during %s without stopping generation",
    async (phase) => {
      const mounted = mountWatch();
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      const [request] = requests;
      assert(request);
      const { chat } = mounted.watch;
      assert(chat);
      if (phase === "body") {
        request.respond("Cached run activity");
        await vi.waitFor(() => expect(textOf(mounted.watch.message)).toBe("Cached run activity"));
        flushSync();
      }
      mounted.dispose();
      await vi.waitFor(() => expect(chat.status).toBe("ready"));
      expect(request.signal.aborted).toBe(true);
      expect(requests.map(({ method }) => method)).toEqual(["GET"]);
      expect(captureException).not.toHaveBeenCalled();
      if (phase === "body") {
        const returned = mountWatch();
        expect(textOf(returned.watch.message)).toBe("Cached run activity");
        await vi.waitFor(() => expect(requests).toHaveLength(2));
        const [, resumed] = requests;
        assert(resumed);
        expect(resumed.signal.aborted).toBe(false);
        resumed.respond("Cached run activity completed");
        resumed.finish();
        await vi.waitFor(() =>
          expect(textOf(returned.watch.message)).toBe("Cached run activity completed"),
        );
        expect(returned.watch.chat?.messages).toHaveLength(1);
      }
    },
  );

  it("cancels an explicit local stop and allows a subsequent attach", async () => {
    const watcher = new RunStreamWatcher({ conversationId: "run-transport", seed: undefined });
    cleanups.add(watcher.dispose);
    watcher.attach();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await watcher.stopReading();
    await vi.waitFor(() => expect(watcher.attached).toBe(false));
    expect(requests[0]?.signal.aborted).toBe(true);
    watcher.attach();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.signal.aborted).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
  });
});
