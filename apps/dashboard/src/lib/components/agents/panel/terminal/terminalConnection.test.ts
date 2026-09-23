import type { TerminalFrameWriter, TerminalTransportOptions } from "./types.ts";
import { Socket } from "@effect/platform";
import { TERMINAL_CLOSE_CODES } from "@reintersect/effect/codingTerminal";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  runTerminalConnection,
  TerminalClosed,
  type TerminalConnectionError,
  TerminalDropped,
} from "./terminalConnection";
import { encodeStart } from "./terminalFrames";

vi.mock("$lib/constants", () => ({ API_URL: "https://api.test" }));
vi.mock("$lib/effect/client", () => ({ ReintersectClientRuntime: {} }));

const OPEN = 1;
const RETRY_WINDOW_MS = 2 * 60 * 1000;

class FakeSocket extends EventTarget {
  readyState = 0;
  binaryType = "blob";
  readonly sent: Array<Uint8Array | string> = [];

  send(frame: Uint8Array | string) {
    this.sent.push(frame);
  }

  close() {}

  open() {
    this.readyState = OPEN;
    this.dispatchEvent(new Event("open"));
  }

  output(text: string) {
    this.dispatchEvent(
      Object.assign(new Event("message"), { data: new TextEncoder().encode(text).buffer }),
    );
  }

  closeWith(code: number, reason = "") {
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  }
}

type SocketScript = (socket: FakeSocket, attempt: number) => void;

const harness = (script: SocketScript) => {
  const sockets: FakeSocket[] = [];
  const onReady = vi.fn<(write: TerminalFrameWriter) => void>();
  const onOutput = vi.fn<(bytes: Uint8Array) => void>();
  const onRetrying = vi.fn<() => void>();
  const options: TerminalTransportOptions = {
    conversationId: "conversation-1",
    tabId: "tab-1",
    dimensions: () => ({ cols: 100, rows: 30 }),
    onReady,
    onOutput,
    onExit: () => undefined,
    onRetrying,
    onClosed: () => undefined,
  };
  const constructor = Layer.succeed(Socket.WebSocketConstructor, () => {
    const socket = new FakeSocket();
    const attempt = sockets.length;
    sockets.push(socket);
    setTimeout(() => script(socket, attempt), 0);

    return socket as unknown as globalThis.WebSocket;
  });
  const fiber = Effect.runFork(runTerminalConnection(options).pipe(Effect.provide(constructor)));

  const settle = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);

    return fiber.unsafePoll();
  };

  return { sockets, onReady, onOutput, onRetrying, settle };
};

const expectFailure = (
  exit: Exit.Exit<unknown, TerminalConnectionError> | null,
  expected: TerminalConnectionError,
) => {
  const failure =
    exit === null
      ? Option.none()
      : Exit.causeOption(exit).pipe(Option.flatMap(Cause.failureOption));

  expect(Option.getOrUndefined(failure)).toMatchObject({ ...expected });
  expect(Option.map(failure, ({ _tag }) => _tag)).toEqual(Option.some(expected._tag));
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runTerminalConnection", () => {
  it("sends the start frame on open and reports ready only once output arrives", async () => {
    const connection = harness((socket, attempt) => {
      if (attempt === 0) socket.open();
    });

    await connection.settle(10);
    const [first] = connection.sockets;

    expect(first?.sent).toEqual([encodeStart({ cols: 100, rows: 30 })]);
    expect(connection.onReady).not.toHaveBeenCalled();

    first?.output("$ ");
    await connection.settle(0);

    expect(connection.onReady).toHaveBeenCalledTimes(1);
    expect(connection.onOutput).toHaveBeenCalledTimes(1);
  });

  it("gives up on a relay that upgrades but never produces output", async () => {
    const connection = harness((socket) => {
      socket.open();
      socket.closeWith(TERMINAL_CLOSE_CODES.upstreamUnavailable);
    });

    expect(await connection.settle(RETRY_WINDOW_MS - 10_000)).toBeNull();

    const exit = await connection.settle(20_000);

    expectFailure(exit, new TerminalDropped({ producedOutput: false }));
    expect(connection.sockets.length).toBeLessThan(30);
    expect(connection.onReady).not.toHaveBeenCalled();
  });

  it("resets the backoff only after a connection that produced output", async () => {
    const outputAt = { attempt: -1 };
    const connection = harness((socket, attempt) => {
      socket.open();
      if (outputAt.attempt === attempt) socket.output("$ ");
      socket.closeWith(1006);
    });

    await connection.settle(RETRY_WINDOW_MS - 30_000);
    outputAt.attempt = connection.sockets.length;

    expect(await connection.settle(RETRY_WINDOW_MS - 10_000)).toBeNull();
    expect(connection.onReady).toHaveBeenCalledTimes(1);

    const exit = await connection.settle(RETRY_WINDOW_MS);

    expectFailure(exit, new TerminalDropped({ producedOutput: false }));
  });

  it("keeps retrying while the relay says the sandbox is not running", async () => {
    const connection = harness((socket) => {
      socket.open();
      socket.closeWith(TERMINAL_CLOSE_CODES.sandboxNotRunning);
    });

    expect(await connection.settle(5000)).toBeNull();
    expect(connection.sockets.length).toBeGreaterThan(1);
    expect(connection.onRetrying).toHaveBeenCalled();
  });

  it.each([
    [TERMINAL_CLOSE_CODES.tabClosed, "tab_closed"],
    [TERMINAL_CLOSE_CODES.capacity, "capacity"],
    [TERMINAL_CLOSE_CODES.leaseLost, "lease_lost"],
    [TERMINAL_CLOSE_CODES.sessionChanged, "session_changed"],
    [TERMINAL_CLOSE_CODES.superseded, "superseded"],
    [TERMINAL_CLOSE_CODES.protocolError, "protocol"],
  ] as const)("fails fast on close code %i", async (code, reason) => {
    const connection = harness((socket) => {
      socket.open();
      socket.closeWith(code);
    });

    const exit = await connection.settle(10);

    expectFailure(exit, new TerminalClosed({ reason }));
    expect(connection.sockets).toHaveLength(1);
    expect(connection.onRetrying).not.toHaveBeenCalled();
  });
});
