import type { Cookies, Headers } from "@effect/platform";
import { HttpServerResponse } from "@effect/platform";
import { Effect, Runtime } from "effect";
import { PreviewStreamClosed } from "#errors";
import { webHeaders } from "#headers";
import { ExecutionCtx } from "#platform";

const closeSocket = (socket: WebSocket, code = 1000, reason = "Preview connection closed") => {
  if (socket.readyState === WebSocket.CLOSED) return;
  socket.close(code, reason);
};

interface BridgeOptions {
  readonly browser: WebSocket;
  readonly upstream: WebSocket;
}

export const bridgeWebSockets = ({ browser, upstream }: BridgeOptions) =>
  Effect.async<void, PreviewStreamClosed>((resume) => {
    const onClose = (event: CloseEvent) => {
      const code = [1005, 1006, 1015].includes(event.code) ? 1000 : event.code;
      closeSocket(browser, code, event.reason);
      closeSocket(upstream, code, event.reason);
      resume(Effect.void.pipe(Effect.ensuring(cleanup)));
    };
    const onError = () =>
      resume(Effect.fail(new PreviewStreamClosed()).pipe(Effect.ensuring(cleanup)));
    const forward = (destination: WebSocket) => (event: MessageEvent) => {
      try {
        destination.send(event.data);
      } catch {
        onError();
      }
    };
    const toUpstream = forward(upstream);
    const toBrowser = forward(browser);
    browser.addEventListener("message", toUpstream);
    upstream.addEventListener("message", toBrowser);
    browser.addEventListener("close", onClose);
    upstream.addEventListener("close", onClose);
    browser.addEventListener("error", onError);
    upstream.addEventListener("error", onError);
    const cleanup = Effect.sync(() => {
      browser.removeEventListener("message", toUpstream);
      upstream.removeEventListener("message", toBrowser);
      browser.removeEventListener("close", onClose);
      upstream.removeEventListener("close", onClose);
      browser.removeEventListener("error", onError);
      upstream.removeEventListener("error", onError);
    });

    browser.accept();
    upstream.accept();

    return cleanup;
  }).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        closeSocket(browser);
        closeSocket(upstream);
      }),
    ),
  );

interface WebSocketProxyOptions {
  readonly response: Response;
  readonly headers: Headers.Headers;
  readonly cookies: Cookies.Cookies;
}

export const websocketProxy = Effect.fn("preview.websocketProxy")(function* ({
  response,
  headers,
  cookies,
}: WebSocketProxyOptions) {
  const context = yield* ExecutionCtx;
  const runtime = yield* Effect.runtime();

  const upstream = response.webSocket;

  if (upstream === null) return yield* new PreviewStreamClosed();

  const { 0: client, 1: browser } = new self.WebSocketPair();
  context.waitUntil(
    Runtime.runPromise(runtime)(
      bridgeWebSockets({ browser, upstream }).pipe(Effect.catchAllCause(() => Effect.void)),
    ),
  );

  return HttpServerResponse.raw(
    new Response(null, {
      status: 101,
      webSocket: client,
      headers: webHeaders({ headers, cookies }),
    }),
    { status: 101, headers },
  );
});
