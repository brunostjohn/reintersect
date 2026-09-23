import type { TerminalCloseReason, TerminalTransport, TerminalTransportOptions } from "./types.ts";
import { Socket } from "@effect/platform";
import {
  TERMINAL_CLIENT_KEEPALIVE_MS,
  TERMINAL_START_TIMEOUT,
  terminalSocketPath,
} from "@reintersect/effect/codingTerminal";
import {
  Effect,
  Either,
  Fiber,
  Layer,
  MutableRef,
  Queue,
  Schedule,
  ScheduleDecision,
  Schema,
} from "effect";
import { API_URL } from "$lib/constants";
import { ReintersectClientRuntime } from "$lib/effect/client";
import { closeReasonOf, decodeControlFrame, encodePing, encodeStart } from "./terminalFrames";
import { TerminalCloseReasonSchema } from "./types.ts";

export class TerminalClosed extends Schema.TaggedError<TerminalClosed>()("TerminalClosed", {
  reason: TerminalCloseReasonSchema,
}) {}

export class TerminalDropped extends Schema.TaggedError<TerminalDropped>()("TerminalDropped", {
  producedOutput: Schema.Boolean,
}) {}

export type TerminalConnectionError = TerminalClosed | TerminalDropped;

const RETRIABLE_CLOSE_REASONS: ReadonlySet<TerminalCloseReason> = new Set([
  "sandbox_not_running",
  "upstream_unavailable",
  "idle",
  "transient",
]);

const RECONNECT_SCHEDULE = Schedule.identity<TerminalConnectionError>().pipe(
  Schedule.whileInput((error) => error._tag === "TerminalDropped"),
  Schedule.zipLeft(
    Schedule.exponential("400 millis").pipe(
      Schedule.jittered,
      Schedule.either(Schedule.spaced("8 seconds")),
      Schedule.upTo("2 minutes"),
    ),
  ),
  Schedule.resetWhen((error) => error._tag === "TerminalDropped" && error.producedOutput),
);

const SOCKET_OPTIONS = { closeCodeIsError: () => true, openTimeout: TERMINAL_START_TIMEOUT };

const ArrayBufferWebSocket = Layer.succeed(Socket.WebSocketConstructor, (url, protocols) => {
  const socket = new globalThis.WebSocket(url, protocols);
  socket.binaryType = "arraybuffer";

  return socket;
});

const socketUrl = ({ conversationId, tabId }: TerminalTransportOptions) =>
  `${API_URL.replace(/^http/u, "ws")}${terminalSocketPath({ conversationId, tabId })}`;

const classifySocketError = (error: Socket.SocketError, producedOutput: boolean) => {
  if (!Socket.SocketCloseError.is(error)) return new TerminalDropped({ producedOutput });

  const reason = closeReasonOf(error.code, error.closeReason ?? "");

  return RETRIABLE_CLOSE_REASONS.has(reason)
    ? new TerminalDropped({ producedOutput })
    : new TerminalClosed({ reason });
};

const connectOnce = (options: TerminalTransportOptions) =>
  Effect.gen(function* () {
    const producedOutput = MutableRef.make(false);
    const outbox = yield* Queue.unbounded<Uint8Array | string>();
    const socket = yield* Socket.makeWebSocket(socketUrl(options), SOCKET_OPTIONS);

    const write = yield* socket.writer;

    const onOutput = (bytes: Uint8Array) => {
      if (bytes.length === 0) return;

      if (!MutableRef.get(producedOutput)) {
        MutableRef.set(producedOutput, true);
        options.onReady((frame) => Queue.unsafeOffer(outbox, frame));
      }

      options.onOutput(bytes);
    };

    const onFrame = (data: string | Uint8Array | ArrayBuffer) => {
      if (typeof data !== "string") {
        onOutput(data instanceof ArrayBuffer ? new Uint8Array(data) : data);
        return;
      }

      const frame = decodeControlFrame(data);
      if (Either.isRight(frame) && frame.right.type === "exit") options.onExit(frame.right.code);
    };

    const onOpen = Queue.offer(outbox, encodeStart(options.dimensions()));

    yield* Queue.take(outbox).pipe(
      Effect.flatMap(write),
      Effect.ignore,
      Effect.forever,
      Effect.forkScoped,
    );
    yield* Queue.offer(outbox, encodePing()).pipe(
      Effect.delay(TERMINAL_CLIENT_KEEPALIVE_MS),
      Effect.forever,
      Effect.forkScoped,
    );

    yield* socket
      .runRaw(onFrame, { onOpen })
      .pipe(
        Effect.catchTag("SocketError", (error) =>
          Effect.fail(classifySocketError(error, MutableRef.get(producedOutput))),
        ),
      );

    return yield* new TerminalDropped({ producedOutput: MutableRef.get(producedOutput) });
  }).pipe(Effect.scoped);

export const runTerminalConnection = (options: TerminalTransportOptions) =>
  connectOnce(options).pipe(
    Effect.retry(
      RECONNECT_SCHEDULE.pipe(
        Schedule.onDecision((_, decision) =>
          Effect.when(Effect.sync(options.onRetrying), () => ScheduleDecision.isContinue(decision)),
        ),
      ),
    ),
    Effect.withSpan("terminal.connection", {
      attributes: { conversationId: options.conversationId, tabId: options.tabId },
    }),
  );

export const liveTerminalTransport: TerminalTransport = (options) => {
  const fiber = ReintersectClientRuntime.runFork(
    runTerminalConnection(options).pipe(
      Effect.catchTags({
        TerminalClosed: ({ reason }) =>
          Effect.sync(() => options.onClosed({ kind: "closed", reason })),
        TerminalDropped: () => Effect.sync(() => options.onClosed({ kind: "exhausted" })),
      }),
      Effect.provide(ArrayBufferWebSocket),
    ),
  );

  return { stop: () => ReintersectClientRuntime.runFork(Fiber.interrupt(fiber)) };
};
