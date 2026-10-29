import type { WebSocketLike } from "@hocuspocus/server";
import { Socket } from "@effect/platform";
import { Cause, Effect, Exit, Option, pipe, Runtime } from "effect";
import {
  STORY_COLLAB_FRAME_TOO_LARGE_CLOSE_CODE,
  STORY_COLLAB_MAX_INBOUND_FRAME_BYTES,
} from "#collab/config";

const READY_STATE_OPEN = 1;
const READY_STATE_CLOSING = 2;
const READY_STATE_CLOSED = 3;

const NORMAL_CLOSE = { code: 1000, reason: "" };
const INTERNAL_ERROR_CLOSE_CODE = 1011;
const FRAME_TOO_LARGE_REASON = "frame-too-large";
const UNSUPPORTED_FRAME_REASON = "unsupported-frame";

export interface CollabSocketCloseEvent {
  readonly code: number;
  readonly reason: string;
}

export interface CollabSocketClient {
  readonly handleMessage: (data: Uint8Array) => void;
  readonly handleClose: (event?: CollabSocketCloseEvent) => void;
}

export interface CollabSocketBridgeOptions {
  readonly socket: Socket.Socket;
  readonly connect: (ws: WebSocketLike) => Effect.Effect<CollabSocketClient>;
}

const closeEventOf = (exit: Exit.Exit<void, Socket.SocketError>) =>
  Exit.match(exit, {
    onSuccess: () => NORMAL_CLOSE,
    onFailure: (cause) =>
      pipe(
        Cause.failureOption(cause),
        Option.filter(Socket.SocketCloseError.is),
        Option.match({
          onNone: () => ({ code: INTERNAL_ERROR_CLOSE_CODE, reason: "" }),
          onSome: ({ code, closeReason }) => ({ code, reason: closeReason ?? "" }),
        }),
      ),
  });

export const bridgeCollabSocket = Effect.fn("collab.socket.bridge")(function* ({
  socket,
  connect,
}: CollabSocketBridgeOptions) {
  const write = yield* socket.writer;
  const runSync = Runtime.runSync(yield* Effect.runtime<never>());
  const state = { readyState: READY_STATE_OPEN };

  const writeNow = (chunk: Uint8Array | Socket.CloseEvent) =>
    write(chunk).pipe(
      Effect.catchTag("SocketError", ({ reason }) =>
        Effect.logWarning("Collab socket write failed").pipe(Effect.annotateLogs("reason", reason)),
      ),
      runSync,
    );
  const close = (code?: number, reason?: string) => {
    if (state.readyState !== READY_STATE_OPEN) return;

    state.readyState = READY_STATE_CLOSING;
    writeNow(new Socket.CloseEvent(code, reason));
  };
  const ws: WebSocketLike = {
    get readyState() {
      return state.readyState;
    },
    send: (data) =>
      ArrayBuffer.isView(data)
        ? writeNow(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
        : close(INTERNAL_ERROR_CLOSE_CODE, UNSUPPORTED_FRAME_REASON),
    close,
  };

  const client = yield* connect(ws);

  yield* socket
    .run((bytes) => {
      if (state.readyState !== READY_STATE_OPEN) return;
      if (bytes.byteLength > STORY_COLLAB_MAX_INBOUND_FRAME_BYTES) {
        return close(STORY_COLLAB_FRAME_TOO_LARGE_CLOSE_CODE, FRAME_TOO_LARGE_REASON);
      }

      client.handleMessage(bytes);
    })
    .pipe(
      Effect.onExit((exit) => {
        const event = closeEventOf(exit);

        return Effect.sync(() => {
          state.readyState = READY_STATE_CLOSED;
          client.handleClose(event);
        }).pipe(Effect.zipRight(Effect.annotateCurrentSpan("collab.close_code", event.code)));
      }),
      Effect.catchTag("SocketError", () => Effect.void),
    );
});
