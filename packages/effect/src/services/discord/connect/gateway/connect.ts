import type { GatewayDispatchPayload } from "discord-api-types/v10";
import type {
  ConnectDiscordGatewayOptions,
  DiscordGatewayHandle,
  DiscordGatewaySession,
  QueuedDiscordDispatch,
} from "./types";
import { CloseCodes, WebSocketShardEvents } from "@discordjs/ws";
import { GatewayCloseCodes, GatewayOpcodes } from "discord-api-types/v10";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Exit,
  FiberSet,
  MutableRef,
  Option,
  Predicate,
  Queue,
  Redacted,
  Schedule,
} from "effect";
import {
  DiscordGatewayConnectError,
  DiscordGatewayFatalCloseError,
  type DiscordGatewayFatalCloseReason,
  DiscordGatewayOverflowError,
  DiscordGatewaySendError,
} from "./errors";
import { DISCORD_GATEWAY_SHARD_ID, DiscordGatewayManager } from "./manager";

export const DISCORD_GATEWAY_QUEUE_CAPACITY = 10_000;

export const DISCORD_GATEWAY_CONNECT_TIMEOUT = Duration.seconds(45);

export const DISCORD_GATEWAY_DESTROY_TIMEOUT = Duration.seconds(5);

export const DISCORD_GATEWAY_SESSION_FLUSH_INTERVAL = Duration.seconds(5);

const HANDOVER_CLOSE_REASON = "Handing the session over";

const FATAL_CLOSES: ReadonlyArray<readonly [number, DiscordGatewayFatalCloseReason]> = [
  [GatewayCloseCodes.AuthenticationFailed, "authenticationFailed"],
  [GatewayCloseCodes.InvalidShard, "invalidShard"],
  [GatewayCloseCodes.ShardingRequired, "shardingRequired"],
  [GatewayCloseCodes.InvalidAPIVersion, "invalidApiVersion"],
  [GatewayCloseCodes.InvalidIntents, "invalidIntents"],
  [GatewayCloseCodes.DisallowedIntents, "disallowedIntents"],
];

type GatewayFailure = DiscordGatewayFatalCloseError | DiscordGatewayOverflowError;

interface GatewayState {
  readonly current: MutableRef.MutableRef<DiscordGatewaySession | null>;
  readonly handled: MutableRef.MutableRef<Option.Option<DiscordGatewaySession>>;
  readonly saved: MutableRef.MutableRef<Option.Option<DiscordGatewaySession>>;
  readonly accepting: MutableRef.MutableRef<boolean>;
  readonly releasing: MutableRef.MutableRef<boolean>;
  readonly queue: Queue.Queue<QueuedDiscordDispatch>;
  readonly failure: Deferred.Deferred<never, GatewayFailure>;
}

const failureMessage = (cause: unknown) =>
  Predicate.isError(cause) ? cause.message : String(cause);

const fatalClose = (code: number) =>
  Option.map(
    Array.findFirst(FATAL_CLOSES, ([fatal]) => fatal === code),
    ([, reason]) => new DiscordGatewayFatalCloseError({ code, reason }),
  );

const neverSettles = () => new Promise<null>(() => undefined);

const acceptDispatch = (
  { accepting, current, queue, failure }: GatewayState,
  { t, s, d }: GatewayDispatchPayload,
) => {
  if (!MutableRef.get(accepting)) return;

  const session = Option.map(Option.fromNullable(MutableRef.get(current)), (live) => ({
    ...live,
    sequence: s,
  }));

  if (Queue.unsafeOffer(queue, { dispatch: { t, s, d }, session })) return;

  MutableRef.set(accepting, false);
  Deferred.unsafeDone(
    failure,
    Exit.fail(new DiscordGatewayOverflowError({ capacity: Queue.capacity(queue) })),
  );
};

const markHandled = (
  { current, handled }: GatewayState,
  reached: Option.Option<DiscordGatewaySession>,
) => {
  const live = MutableRef.get(current);

  if (Option.exists(reached, ({ sessionId }) => sessionId === live?.sessionId)) {
    MutableRef.set(handled, reached);
  }
};

const closeForHandover = (manager: DiscordGatewayManager) =>
  Effect.tryPromise({
    try: async () => {
      await manager.destroy({ code: CloseCodes.Resuming, reason: HANDOVER_CLOSE_REASON });
    },
    catch: failureMessage,
  }).pipe(
    Effect.interruptible,
    Effect.timeout(DISCORD_GATEWAY_DESTROY_TIMEOUT),
    Effect.catchAll((error) =>
      Effect.logWarning("Discord gateway did not close cleanly", { error: String(error) }),
    ),
  );

export const connectDiscordGateway = Effect.fn("discord.gateway.open")(function* <R>({
  rest,
  token,
  intents,
  gatewayUrl,
  queueCapacity,
  session,
  onDispatch,
}: ConnectDiscordGatewayOptions<R>) {
  const report = yield* FiberSet.makeRuntime<never>();
  const queue = yield* Queue.dropping<QueuedDiscordDispatch>(queueCapacity);
  const failure = yield* Deferred.make<never, GatewayFailure>();

  const initial = yield* session.load;
  const state: GatewayState = {
    current: MutableRef.make(Option.getOrNull(initial)),
    handled: MutableRef.make(initial),
    saved: MutableRef.make(initial),
    accepting: MutableRef.make(true),
    releasing: MutableRef.make(false),
    queue,
    failure,
  };

  const manager = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const created = new DiscordGatewayManager({
        rest,
        token: Redacted.value(token),
        intents,
        gatewayUrl,
        retrieveSession: () =>
          MutableRef.get(state.releasing) ? neverSettles() : MutableRef.get(state.current),
        updateSession: (next) => {
          if (MutableRef.get(state.releasing)) return;

          MutableRef.set(state.current, next);
          if (next === null) MutableRef.set(state.handled, Option.none());
        },
      });

      created.on(WebSocketShardEvents.Dispatch, (payload) => acceptDispatch(state, payload));
      created.on(WebSocketShardEvents.Error, (error) => {
        report(Effect.logWarning("Discord gateway shard error", { message: error.message }));
      });
      created.on(WebSocketShardEvents.Closed, (code) => {
        Option.match(fatalClose(code), {
          onNone: () => report(Effect.logInfo("Discord gateway connection closed", { code })),
          onSome: (fatal) => Deferred.unsafeDone(state.failure, Exit.fail(fatal)),
        });
      });

      return created;
    }),
    (created) =>
      Effect.zipRight(
        Effect.sync(() => {
          MutableRef.set(state.accepting, false);
          MutableRef.set(state.releasing, true);
        }),
        closeForHandover(created),
      ),
  );
  const persist = Effect.suspend(() => {
    const latest = MutableRef.get(state.handled);

    return session.save(latest).pipe(
      Effect.zipRight(Effect.sync(() => MutableRef.set(state.saved, latest))),
      Effect.when(() => latest !== MutableRef.get(state.saved)),
    );
  });

  yield* Effect.addFinalizer(() => persist);
  yield* persist.pipe(
    Effect.withSpan("discord.gateway.session.flush", { root: true }),
    Effect.repeat(Schedule.spaced(DISCORD_GATEWAY_SESSION_FLUSH_INTERVAL)),
    Effect.forkScoped,
  );
  yield* Queue.take(state.queue).pipe(
    Effect.flatMap(({ dispatch, session: reached }) =>
      onDispatch(dispatch).pipe(
        Effect.catchAllDefect((defect) =>
          Effect.logError("Discord gateway dispatch handler died", {
            event: dispatch.t,
            sequence: dispatch.s,
            defect,
          }),
        ),
        Effect.withSpan("discord.gateway.dispatch", {
          root: true,
          attributes: { "discord.event": dispatch.t, "discord.sequence": dispatch.s },
        }),
        Effect.zipRight(Effect.sync(() => markHandled(state, reached))),
      ),
    ),
    Effect.forever,
    Effect.forkScoped,
  );

  yield* Effect.tryPromise({
    try: () => manager.connect(),
    catch: (cause) =>
      new DiscordGatewayConnectError({ reason: "failed", message: failureMessage(cause) }),
  }).pipe(
    Effect.timeoutFail({
      duration: DISCORD_GATEWAY_CONNECT_TIMEOUT,
      onTimeout: () =>
        new DiscordGatewayConnectError({
          reason: "timeout",
          message: "The Discord gateway did not become ready in time.",
        }),
    }),
    Effect.catchTag("DiscordGatewayConnectError", (error) =>
      Effect.gen(function* () {
        const failed = yield* Deferred.poll(state.failure);

        if (Option.isSome(failed)) return yield* failed.value;

        return yield* error;
      }),
    ),
    Effect.withSpan("discord.gateway.connect"),
  );

  return {
    requestGuildMembers: Effect.fn("discord.gateway.requestGuildMembers")(function* (
      guildId: string,
    ) {
      yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

      yield* Effect.tryPromise({
        try: async () => {
          await manager.send(DISCORD_GATEWAY_SHARD_ID, {
            op: GatewayOpcodes.RequestGuildMembers,
            d: { guild_id: guildId, query: "", limit: 0 },
          });
        },
        catch: (cause) =>
          new DiscordGatewaySendError({
            operation: "requestGuildMembers",
            message: failureMessage(cause),
          }),
      });
    }),
    failed: Deferred.await(state.failure),
  } satisfies DiscordGatewayHandle;
});
