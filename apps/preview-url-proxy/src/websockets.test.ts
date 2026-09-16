import { expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { vi } from "vitest";
import { bridgeWebSockets } from "#websockets";

const socketFixture = () => {
  const events = new EventTarget<WebSocketEventMap>();
  const send = vi.fn();
  const close = vi.fn();
  const accept = vi.fn();
  const removeEventListener = vi.fn(events.removeEventListener.bind(events));
  const socket = {
    readyState: 1,
    send,
    close,
    accept,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener,
    dispatchEvent: events.dispatchEvent.bind(events),
    serializeAttachment: vi.fn(),
    deserializeAttachment: vi.fn(() => null),
    url: null,
    protocol: null,
    extensions: null,
  } satisfies WebSocket;

  return { socket, events, send, close, accept, removeEventListener };
};

it.effect("preserves text and binary WebSocket frames and closes both peers", () =>
  Effect.gen(function* () {
    const browser = socketFixture();
    const upstream = socketFixture();
    const fiber = yield* Effect.fork(
      bridgeWebSockets({ browser: browser.socket, upstream: upstream.socket }),
    );
    yield* Effect.yieldNow();
    expect(browser.accept).toHaveBeenCalledOnce();
    expect(upstream.accept).toHaveBeenCalledOnce();
    const binary = new Uint8Array([0, 255, 12]).buffer;
    browser.events.dispatchEvent(new MessageEvent("message", { data: "hmr-text" }));
    upstream.events.dispatchEvent(new MessageEvent("message", { data: binary }));
    expect(upstream.send).toHaveBeenCalledWith("hmr-text");
    expect(browser.send).toHaveBeenCalledWith(binary);
    upstream.events.dispatchEvent(new CloseEvent("close", { code: 1001, reason: "app stopped" }));
    yield* Fiber.join(fiber);
    expect(browser.close).toHaveBeenCalledWith(1001, "app stopped");
    expect(upstream.close).toHaveBeenCalledWith(1001, "app stopped");
    expect(browser.removeEventListener).toHaveBeenCalledTimes(3);
    expect(upstream.removeEventListener).toHaveBeenCalledTimes(3);
  }),
);

it.effect("interruption closes sockets and removes message handlers", () =>
  Effect.gen(function* () {
    const browser = socketFixture();
    const upstream = socketFixture();
    const fiber = yield* Effect.fork(
      bridgeWebSockets({ browser: browser.socket, upstream: upstream.socket }),
    );
    yield* Effect.yieldNow();
    yield* Fiber.interrupt(fiber);
    expect(browser.close).toHaveBeenCalled();
    expect(upstream.close).toHaveBeenCalled();
    browser.events.dispatchEvent(new MessageEvent("message", { data: "after-revocation" }));
    expect(upstream.send).not.toHaveBeenCalled();
  }),
);
