import type { NodeResponseLike } from "@reintersect/sdk/app";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineRoute, toNodeHandler } from "@reintersect/sdk/app";
import { Effect } from "effect";
import { vi } from "vitest";
import { signDelivery } from "#app/webhookSignature";
import { app, deliveredTicket, envelope, SIGNING_SECRET } from "./deliveryApp";

interface NodeRequestOptions {
  readonly url: string;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Record<string, string>;
}

const nodeRequest = ({ url, method = "GET", body = "", headers = {} }: NodeRequestOptions) => ({
  method,
  url,
  headers,
  [Symbol.asyncIterator]: () => {
    const parts = [new TextEncoder().encode(body.slice(0, 10)), body.slice(10)][Symbol.iterator]();

    return { next: () => Promise.resolve(parts.next()) };
  },
});

class CapturedResponse implements NodeResponseLike {
  statusCode = 0;
  headersSent = false;
  writableFinished = false;
  readonly headers = new Map<string, string | ReadonlyArray<string>>();
  readonly chunks: Array<Uint8Array> = [];
  readonly ended: Promise<void>;
  readonly firstChunk: Promise<void>;
  private readonly events = new EventTarget();
  private finish: () => void = () => undefined;
  private chunked: () => void = () => undefined;

  constructor() {
    this.ended = new Promise((resolve) => {
      this.finish = resolve;
    });
    this.firstChunk = new Promise((resolve) => {
      this.chunked = resolve;
    });
  }

  setHeader(name: string, value: string | ReadonlyArray<string>) {
    this.headers.set(name, value);
  }

  flushHeaders() {
    this.headersSent = true;
  }

  write(chunk: Uint8Array) {
    this.headersSent = true;
    this.chunks.push(chunk);
    this.chunked();
    return true;
  }

  end() {
    this.writableFinished = true;
    this.finish();
  }

  once(event: "close" | "drain", listener: () => void) {
    this.events.addEventListener(event, listener, { once: true });
  }

  off(event: "drain", listener: () => void) {
    this.events.removeEventListener(event, listener);
  }

  disconnect() {
    this.events.dispatchEvent(new Event("close"));
  }

  get body() {
    return new Uint8Array(this.chunks.flatMap((chunk) => [...chunk]));
  }
}

const BYTES = new Uint8Array([0, 255, 128, 10, 13, 0xc3, 0x28]);

const routes = createReintersectApp({ name: "Node routes" })
  .addRoute(
    defineRoute({
      method: "GET",
      path: "/binary",
      handler: () => {
        const headers = new Headers({ "content-type": "application/octet-stream" });

        headers.append("set-cookie", "a=1; Path=/");
        headers.append("set-cookie", "b=2; Path=/");
        return new Response(BYTES, { headers });
      },
    }),
  )
  .addRoute(
    defineRoute({
      method: "GET",
      path: "/stream",
      handler: ({ request }) => {
        const cancelled = vi.fn();

        streams.push({ cancelled, signal: request.signal });
        return new Response(
          new ReadableStream<Uint8Array>({
            start: (controller) => controller.enqueue(new TextEncoder().encode("data: one\n\n")),
            cancel: cancelled,
          }),
          { headers: { "content-type": "text/event-stream" } },
        );
      },
    }),
  );

const streams: Array<{ readonly cancelled: () => void; readonly signal: AbortSignal }> = [];

describe("toNodeHandler", () => {
  it("adapts Node requests and responses to the fetch handler", async () => {
    vi.stubEnv("REINTERSECT_APP_SIGNING_SECRET", SIGNING_SECRET);
    vi.stubEnv("API_TOKEN", "tok");

    const body = JSON.stringify(
      envelope("block.render", { block: deliveredTicket(), mode: "interactive" }, { team: "acme" }),
    );
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await Effect.runPromise(
      signDelivery({ secret: SIGNING_SECRET, webhookId: "msg_node", timestamp, body }),
    );
    const response = new CapturedResponse();

    toNodeHandler(app)(
      nodeRequest({
        url: "/reintersect",
        method: "POST",
        body,
        headers: {
          "content-type": "application/json",
          "webhook-id": "msg_node",
          "webhook-timestamp": String(timestamp),
          "webhook-signature": signature,
        },
      }),
      response,
    );
    await response.ended;

    expect(response.statusCode).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(JSON.parse(new TextDecoder().decode(response.body))).toMatchObject({
      tree: { type: "uiBlock" },
    });
  });

  it("writes binary bodies byte for byte and keeps every set-cookie header", async () => {
    const response = new CapturedResponse();

    toNodeHandler(routes)(nodeRequest({ url: "/binary" }), response);
    await response.ended;

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual(BYTES);
    expect(response.headers.get("set-cookie")).toEqual(["a=1; Path=/", "b=2; Path=/"]);
  });

  it("streams event-stream chunks as they arrive and aborts when the client goes away", async () => {
    const response = new CapturedResponse();

    toNodeHandler(routes)(nodeRequest({ url: "/stream" }), response);
    await response.firstChunk;

    const [stream] = streams;

    expect(response.headersSent).toBe(true);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(new TextDecoder().decode(response.body)).toBe("data: one\n\n");
    expect(response.writableFinished).toBe(false);
    expect(stream?.signal.aborted).toBe(false);

    response.disconnect();
    await vi.waitFor(() => expect(stream?.cancelled).toHaveBeenCalled());

    expect(stream?.signal.aborted).toBe(true);
    expect(response.writableFinished).toBe(false);
  });
});
