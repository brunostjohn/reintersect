import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { createServer } from "node:http";
import { Effect, FiberSet, Match, Option, Ref, Schema, Stream } from "effect";
import {
  closeCodeOf,
  closePayload,
  decodeWebSocketChunk,
  EMPTY_WEBSOCKET_DECODER,
  encodeWebSocketFrame,
  upgradeResponse,
  WEBSOCKET_OPCODES,
} from "#testFixtures/discordEmulator/gatewayFrames";

const LOOPBACK = "127.0.0.1";

const UPGRADE_REQUIRED = 426;

const NORMAL_CLOSURE = 1000;

const BoundAddress = Schema.Struct({ port: Schema.Number });

export interface DiscordGatewayConnection {
  readonly id: number;
  readonly send: (payload: unknown) => Effect.Effect<void>;
  readonly close: (code: number) => Effect.Effect<void>;
}

export interface DiscordGatewayHandlers {
  readonly onOpen: (connection: DiscordGatewayConnection) => Effect.Effect<void>;
  readonly onMessage: (connection: DiscordGatewayConnection, text: string) => Effect.Effect<void>;
  readonly onClose: (
    connection: DiscordGatewayConnection,
    code: Option.Option<number>,
  ) => Effect.Effect<void>;
}

interface Upgrade {
  readonly id: number;
  readonly key: string;
  readonly socket: Duplex;
  readonly head: Buffer;
}

const listen = Effect.acquireRelease(
  Effect.async<ReturnType<typeof createServer>>((resume) => {
    const server = createServer((_, response) => {
      response.writeHead(UPGRADE_REQUIRED);
      response.end();
    });

    server.once("listening", () => resume(Effect.succeed(server)));
    server.once("error", (cause) => resume(Effect.die(cause)));
    server.listen(0, LOOPBACK);
  }),
  (server) =>
    Effect.async<void>((resume) => {
      server.closeAllConnections();
      server.close(() => resume(Effect.void));
    }),
);

const chunksFrom = ({ socket, head }: Upgrade) =>
  Stream.concat(
    Stream.make(head),
    Stream.asyncPush<Buffer>(
      (emit) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            socket.on("data", (chunk: Buffer) => emit.single(chunk));
            socket.once("end", () => emit.end());
            socket.once("close", () => emit.end());
            socket.once("error", () => emit.end());
          }),
          () => Effect.sync(() => socket.destroy()),
        ),
      { bufferSize: "unbounded" },
    ),
  );

const serve = (handlers: DiscordGatewayHandlers, upgrade: Upgrade) => {
  const { id, key, socket } = upgrade;

  const close = (code: number) =>
    Effect.sync(() => {
      if (socket.writableEnded) return;

      socket.end(encodeWebSocketFrame(WEBSOCKET_OPCODES.close, closePayload(code)));
    });
  const write = (opcode: number, payload: Buffer) =>
    Effect.sync(() => {
      if (socket.writableEnded) return;

      socket.write(encodeWebSocketFrame(opcode, payload));
    });
  const connection: DiscordGatewayConnection = {
    id,
    send: (payload) => write(WEBSOCKET_OPCODES.text, Buffer.from(JSON.stringify(payload))),
    close,
  };

  return Effect.gen(function* () {
    yield* Effect.sync(() => socket.write(upgradeResponse(key)));
    yield* handlers.onOpen(connection);

    const closed = yield* chunksFrom(upgrade).pipe(
      Stream.mapAccum(EMPTY_WEBSOCKET_DECODER, decodeWebSocketChunk),
      Stream.flattenIterables,
      Stream.runFoldEffect(Option.none<number>(), (code, frame) =>
        Match.value(frame.opcode).pipe(
          Match.when(WEBSOCKET_OPCODES.text, () =>
            Effect.as(handlers.onMessage(connection, frame.payload.toString("utf8")), code),
          ),
          Match.when(WEBSOCKET_OPCODES.ping, () =>
            Effect.as(write(WEBSOCKET_OPCODES.pong, frame.payload), code),
          ),
          Match.when(WEBSOCKET_OPCODES.close, () => {
            const received = closeCodeOf(frame);

            return Effect.as(close(Option.getOrElse(received, () => NORMAL_CLOSURE)), received);
          }),
          Match.orElse(() => Effect.succeed(code)),
        ),
      ),
    );

    yield* handlers.onClose(connection, closed);
  });
};

export const listenGateway = Effect.fn("discordEmulator.listenGateway")(function* (
  handlers: DiscordGatewayHandlers,
) {
  const server = yield* listen;
  const run = yield* FiberSet.makeRuntime<never>();
  const connectionIds = yield* Ref.make(0);

  const { port } = yield* Schema.decodeUnknown(BoundAddress)(server.address()).pipe(Effect.orDie);

  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const key = request.headers["sec-websocket-key"];

    if (key === undefined) {
      socket.destroy();
      return;
    }

    run(
      Effect.flatMap(
        Ref.updateAndGet(connectionIds, (count) => count + 1),
        (id) => serve(handlers, { id, key, socket, head }),
      ),
    );
  });

  return `ws://${LOOPBACK}:${port}`;
});
