import type { Socket } from "@effect/platform";
import type { DeliveryView } from "#cli/ui/types";
import type { CliLocalAppError, CliSessionRejectedError } from "./errors";
import type { LocalRequest, LocalResponse } from "./localApp";
import type { RelayConnection } from "./relaySocket";
import {
  APP_DEV_RELAY_CLOSE_CODES,
  APP_DEV_RELAY_IDLE_TIMEOUT,
  type AppDevRelayClientFrame,
  AppDevRelayClientFrameJsonSchema,
  type AppDevRelayDeliveryFrame,
  AppDevRelayServerFrameJsonSchema,
} from "@reintersect/api/apps";
import {
  Array,
  Effect,
  FiberSet,
  Match,
  Option,
  Predicate,
  Queue,
  Ref,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { RELAY_RECONNECT_ATTEMPTS, RELAY_RECONNECT_BASE, RELAY_RECONNECT_MAX } from "./constants";
import { CliRelayStoppedError, RelayDisconnected } from "./errors";
import { relayResponseFrame } from "./relayFrames";
import { RelaySockets } from "./relaySocket";

export interface RelayTarget {
  readonly devInstallId: string;
  readonly manifestHash: string;
}

export interface RelayOptions {
  readonly connection: RelayConnection;
  readonly target: Effect.Effect<RelayTarget>;
  readonly resync: Effect.Effect<void>;
  readonly checkSession: Effect.Effect<void, CliSessionRejectedError>;
  readonly replay: (request: LocalRequest) => Effect.Effect<LocalResponse, CliLocalAppError>;
  readonly onReady: Effect.Effect<void>;
  readonly onDelivery: (delivery: DeliveryView) => Effect.Effect<void>;
  readonly onReconnecting: Effect.Effect<void>;
}

const RESYNC_CODES: ReadonlyArray<number> = [
  APP_DEV_RELAY_CLOSE_CODES.installNotFound,
  APP_DEV_RELAY_CLOSE_CODES.manifestOutdated,
];

const RECONNECT_SCHEDULE = Schedule.recurWhile(
  (error: RelayDisconnected | CliSessionRejectedError) =>
    error._tag === "RelayDisconnected" && error.action !== "stop",
).pipe(
  Schedule.intersect(
    Schedule.exponential(RELAY_RECONNECT_BASE).pipe(
      Schedule.union(Schedule.spaced(RELAY_RECONNECT_MAX)),
      Schedule.jittered,
    ),
  ),
  Schedule.intersect(Schedule.recurs(RELAY_RECONNECT_ATTEMPTS)),
);

const textDecoder = new TextDecoder();

const stopWith = (reason: NonNullable<RelayDisconnected["reason"]>) =>
  new RelayDisconnected({ action: "stop", reason });

const relayDisconnectOf = (error: Socket.SocketError) =>
  error.reason === "Close"
    ? Match.value(error.code).pipe(
        Match.when(APP_DEV_RELAY_CLOSE_CODES.protocolError, () => stopWith("protocol")),
        Match.when(APP_DEV_RELAY_CLOSE_CODES.frameTooLarge, () => stopWith("frameTooLarge")),
        Match.when(APP_DEV_RELAY_CLOSE_CODES.superseded, () => stopWith("superseded")),
        Match.when(
          (code) => Array.contains(RESYNC_CODES, code),
          () => new RelayDisconnected({ action: "resync" }),
        ),
        Match.orElse(() => new RelayDisconnected({ action: "reconnect" })),
      )
    : new RelayDisconnected({ action: "reconnect" });

const connectOnce = (options: RelayOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const sockets = yield* RelaySockets;

      const target = yield* options.target;
      const socket = yield* sockets.open(options.connection);
      const write = yield* socket.writer;
      const inbox = yield* Queue.unbounded<string>();
      const deliveries = yield* FiberSet.make();
      const ready = yield* Ref.make(false);

      const send = (frame: AppDevRelayClientFrame) =>
        Schema.encode(AppDevRelayClientFrameJsonSchema)(frame).pipe(
          Effect.orDie,
          Effect.flatMap(write),
        );
      const deliver = (frame: AppDevRelayDeliveryFrame) =>
        FiberSet.run(
          deliveries,
          relayResponseFrame(frame, options.replay).pipe(
            Effect.tap(({ delivery }) => options.onDelivery(delivery)),
            Effect.flatMap(({ frame: response }) => send(response)),
            Effect.catchTag("SocketError", () => Effect.void),
          ),
        );
      const handle = (raw: string) =>
        Option.match(Schema.decodeUnknownOption(AppDevRelayServerFrameJsonSchema)(raw), {
          onNone: () => Effect.void,
          onSome: (frame) =>
            Match.value(frame).pipe(
              Match.discriminatorsExhaustive("kind")({
                ready: () => Ref.set(ready, true).pipe(Effect.zipRight(options.onReady)),
                delivery: (delivery) => Effect.asVoid(deliver(delivery)),
                ping: () => send({ kind: "pong" }),
                pong: () => Effect.void,
              }),
            ),
        });
      const reading = socket.runRaw(
        (data) => Queue.offer(inbox, Predicate.isString(data) ? data : textDecoder.decode(data)),
        {
          onOpen: Effect.orDie(
            send({
              kind: "hello",
              devInstallId: target.devInstallId,
              appVersionHash: target.manifestHash,
            }),
          ),
        },
      );
      const handling = Stream.fromQueue(inbox).pipe(
        Stream.timeoutFail(
          () => new RelayDisconnected({ action: "reconnect" }),
          APP_DEV_RELAY_IDLE_TIMEOUT,
        ),
        Stream.runForEach(handle),
      );

      return yield* Effect.raceFirst(reading, handling).pipe(
        Effect.zipRight(Effect.fail(new RelayDisconnected({ action: "reconnect" }))),
        Effect.catchTag("SocketError", (error) => Effect.fail(relayDisconnectOf(error))),
        Effect.catchTag("RelayDisconnected", (disconnect) =>
          Effect.if(Ref.get(ready), {
            onTrue: () => Effect.succeed(disconnect),
            onFalse: () => Effect.fail(disconnect),
          }),
        ),
      );
    }),
  );

const reconnecting = (options: RelayOptions, { action }: RelayDisconnected) =>
  Match.value(action).pipe(
    Match.when("resync", () => options.resync.pipe(Effect.zipRight(options.onReconnecting))),
    Match.when("reconnect", () => options.onReconnecting),
    Match.orElse(() => Effect.void),
  );

const connectUntilReady = (options: RelayOptions) =>
  Effect.gen(function* () {
    const checkSessionOnce = yield* Effect.once(options.checkSession);

    return yield* connectOnce(options).pipe(
      Effect.tapError((disconnect) =>
        Effect.when(
          checkSessionOnce.pipe(Effect.zipRight(reconnecting(options, disconnect))),
          () => disconnect.action !== "stop",
        ),
      ),
      Effect.retry(RECONNECT_SCHEDULE),
    );
  });

export const runRelay = (options: RelayOptions) =>
  connectUntilReady(options).pipe(
    Effect.flatMap((disconnect) =>
      disconnect.action === "stop" ? Effect.fail(disconnect) : reconnecting(options, disconnect),
    ),
    Effect.forever,
    Effect.catchTag("RelayDisconnected", ({ reason }) =>
      Effect.fail(new CliRelayStoppedError({ reason: reason ?? "unreachable" })),
    ),
  );
