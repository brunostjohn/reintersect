import type { AppDevRelaySessionOptions } from "./types";
import { Buffer } from "node:buffer";
import { Socket } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import {
  APP_DEV_RELAY_CLOSE_CODES,
  APP_DEV_RELAY_HEARTBEAT_INTERVAL,
  APP_DEV_RELAY_HELLO_TIMEOUT,
  APP_DEV_RELAY_IDLE_TIMEOUT,
  APP_DEV_RELAY_MAX_BODY_BYTES,
  APP_DEV_RELAY_MAX_FRAME_BYTES,
  AppDevRelayClientFrameJsonSchema,
  type AppDevRelayCloseKey,
  type AppDevRelayServerFrame,
  AppDevRelayServerFrameJsonSchema,
} from "@reintersect/api/apps";
import { AppDevRelayHub } from "@reintersect/effect/services";
import {
  Clock,
  Deferred,
  Duration,
  Effect,
  Match,
  Option,
  Predicate,
  Queue,
  Ref,
  Schedule,
  Schema,
} from "effect";
import { loadAppDevRelayInstall } from "./install";
import { holdAppDevSessionLiveness } from "./liveness";
import { AppDevRelayClosed } from "./types";

const INBOUND_BACKLOG_FRAMES = 64;

const IDLE_CHECK_INTERVAL = Duration.seconds(5);

const ATTACH_TIMEOUT = Duration.seconds(10);

export const runAppDevRelaySession = Effect.fn("apps.devRelay.session")(function* ({
  socket,
  developer,
}: AppDevRelaySessionOptions) {
  const hub = yield* AppDevRelayHub;

  const connectionId = createId();
  const write = yield* socket.writer;
  const inbound = yield* Queue.bounded<string>(INBOUND_BACKLOG_FRAMES);
  const lastFrameAt = yield* Ref.make(yield* Clock.currentTimeMillis);

  const close = (key: AppDevRelayCloseKey) =>
    write(new Socket.CloseEvent(APP_DEV_RELAY_CLOSE_CODES[key], key)).pipe(
      Effect.ignore,
      Effect.zipRight(Effect.fail(new AppDevRelayClosed({ key }))),
    );
  const send = (frame: AppDevRelayServerFrame) =>
    Schema.encode(AppDevRelayServerFrameJsonSchema)(frame).pipe(
      Effect.orDie,
      Effect.flatMap(write),
    );

  const receive = (data: string | Uint8Array) =>
    Effect.gen(function* () {
      if (!Predicate.isString(data)) return yield* close("protocolError");
      if (Buffer.byteLength(data) > APP_DEV_RELAY_MAX_FRAME_BYTES) {
        return yield* close("frameTooLarge");
      }
      if (!inbound.unsafeOffer(data)) return yield* close("protocolError");

      yield* Ref.set(lastFrameAt, yield* Clock.currentTimeMillis);
    });

  const nextFrame = Queue.take(inbound).pipe(
    Effect.map(Schema.decodeUnknownOption(AppDevRelayClientFrameJsonSchema)),
    Effect.flatMap(Option.match({ onNone: () => close("protocolError"), onSome: Effect.succeed })),
  );

  const session = Effect.gen(function* () {
    const hello = yield* nextFrame.pipe(
      Effect.timeout(APP_DEV_RELAY_HELLO_TIMEOUT),
      Effect.catchTag("TimeoutException", () => close("helloTimeout")),
    );

    if (hello.kind !== "hello") return yield* close("protocolError");

    const install = yield* loadAppDevRelayInstall({
      developer,
      devInstallId: hello.devInstallId,
    }).pipe(
      Effect.catchTag("PrismaConnectionError", () => close("unavailable")),
      Effect.flatMap(
        Option.match({ onNone: () => close("installNotFound"), onSome: Effect.succeed }),
      ),
    );

    if (install.manifestHash !== hello.appVersionHash) return yield* close("manifestOutdated");

    const connection = yield* hub.attach({ installId: install.id, connectionId, send }).pipe(
      Effect.timeout(ATTACH_TIMEOUT),
      Effect.catchTags({
        RedisError: () => close("unavailable"),
        TimeoutException: () => close("unavailable"),
      }),
    );

    const liveness = yield* holdAppDevSessionLiveness(install.id);
    yield* send({ kind: "ready" });
    yield* Effect.annotateCurrentSpan({
      "app.id": install.appId,
      "app.install_id": install.id,
      "app.dev_relay.connection_id": connectionId,
    });
    yield* Effect.logInfo("Dev relay connected", { installId: install.id, connectionId });

    const frames = nextFrame.pipe(
      Effect.flatMap((frame) =>
        Match.value(frame).pipe(
          Match.discriminatorsExhaustive("kind")({
            hello: () => close("protocolError"),
            ping: () => send({ kind: "pong" }),
            pong: () => Effect.void,
            response: (response) =>
              Effect.if(Buffer.byteLength(response.body) > APP_DEV_RELAY_MAX_BODY_BYTES, {
                onTrue: () => close("frameTooLarge"),
                onFalse: () => connection.resolve(response),
              }),
          }),
        ),
      ),
      Effect.forever,
    );
    const heartbeat = send({ kind: "ping" }).pipe(
      Effect.zipRight(connection.refresh),
      Effect.flatMap((owned) =>
        Effect.if(owned, { onTrue: () => liveness.reassert, onFalse: () => close("superseded") }),
      ),
      Effect.schedule(Schedule.spaced(APP_DEV_RELAY_HEARTBEAT_INTERVAL)),
    );
    const idleWatchdog = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const lastSeenAt = yield* Ref.get(lastFrameAt);

      if (now - lastSeenAt >= Duration.toMillis(APP_DEV_RELAY_IDLE_TIMEOUT)) {
        return yield* close("heartbeatTimeout");
      }
    }).pipe(Effect.schedule(Schedule.spaced(IDLE_CHECK_INTERVAL)));
    const superseded = Deferred.await(connection.superseded).pipe(
      Effect.zipRight(close("superseded")),
    );

    return yield* frames.pipe(
      Effect.raceFirst(heartbeat),
      Effect.raceFirst(idleWatchdog),
      Effect.raceFirst(superseded),
    );
  });

  yield* socket.runRaw(receive).pipe(
    Effect.raceFirst(session),
    Effect.asVoid,
    Effect.catchTags({
      AppDevRelayClosed: ({ key }) =>
        Effect.annotateCurrentSpan("app.dev_relay.close", key).pipe(
          Effect.zipRight(Effect.logInfo("Dev relay closed", { connectionId, reason: key })),
        ),
      SocketError: () => Effect.logInfo("Dev relay disconnected", { connectionId }),
    }),
  );
}, Effect.scoped);
