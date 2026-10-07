import type { DiscordSelf } from "#connect/discord/gateway/types";
import {
  CONNECT_GATEWAY_INTENTS,
  DiscordApi,
  DiscordConnect,
  RedisClientService,
} from "@reintersect/effect/services";
import { DiscordGatewayConnector } from "@reintersect/effect/services/discordGateway";
import {
  Cause,
  Config,
  Duration,
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  Layer,
  Option,
  Predicate,
  type Redacted,
  Schedule,
} from "effect";
import { DiscordGuildCache } from "#connect/discord/gateway/cache";
import { runDiscordCatchUp } from "#connect/discord/gateway/catchUp";
import { handleDiscordDispatch } from "#connect/discord/gateway/dispatch";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { DiscordRosterHooks, DiscordRosterHooksLive } from "#connect/discord/gateway/rosterHooks";
import {
  discordGatewaySessionStore,
  recordDiscordIdentify,
} from "#connect/discord/gateway/session";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const CONNECT_DISCORD_GATEWAY_LEASE = "connect-discord-gateway";

export const DISCORD_GATEWAY_RETRY_COOLDOWN = Duration.seconds(30);

const CONNECT_RETRY = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.union(Schedule.spaced(Duration.minutes(1))),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(10)),
);

const isFatal = (error: unknown) => Predicate.isTagged(error, "DiscordGatewayFatalCloseError");

const resolveSelf = Effect.gen(function* () {
  const discord = yield* DiscordConnect;

  const { id } = yield* discord.currentUser;
  const applicationId = yield* discord.clientId;

  return { botUserId: id, applicationId } satisfies DiscordSelf;
});

const freshIdentify = (self: DiscordSelf) =>
  Effect.zipRight(recordDiscordIdentify, runDiscordCatchUp(self)).pipe(
    Effect.withSpan("connect.discord.gateway.freshIdentify", { root: true }),
  );

const runGateway = Effect.fnUntraced(function* (token: Redacted.Redacted<string>) {
  const connector = yield* DiscordGatewayConnector;
  const cache = yield* DiscordGuildCache;
  const hooks = yield* DiscordRosterHooks;

  const self = yield* resolveSelf;
  const session = yield* discordGatewaySessionStore;
  const catchUps = yield* FiberHandle.make<void, never>();
  const gateway = yield* connector.connect({
    token,
    intents: CONNECT_GATEWAY_INTENTS,
    session,
    onDispatch: (dispatch) =>
      Effect.zipRight(
        handleDiscordDispatch({ dispatch, self }),
        Effect.when(
          FiberHandle.run(catchUps, freshIdentify(self)),
          () => dispatch.t === DiscordApi.GatewayDispatchEvents.Ready,
        ),
      ).pipe(Effect.asVoid),
  });

  yield* Effect.logInfo("Connected to the Discord gateway");
  yield* hooks.started({ requestGuildMembers: gateway.requestGuildMembers, guild: cache.guild });

  return yield* gateway.failed;
}, Effect.scoped);

const holdLease = Effect.fnUntraced(function* (token: Redacted.Redacted<string>) {
  const redis = yield* RedisClientService;

  yield* redis.synchronizedMutex(CONNECT_DISCORD_GATEWAY_LEASE).awaitLock;
  yield* Effect.logInfo("Holding the Discord gateway lease");

  return yield* runGateway(token).pipe(
    Effect.tapError((error) => Effect.logWarning("Discord gateway connection ended", { error })),
    Effect.retry({ schedule: CONNECT_RETRY, while: (error) => !isFatal(error) }),
  );
}, Effect.scoped);

const leadOnce = Effect.fnUntraced(function* (token: Redacted.Redacted<string>) {
  const tenure = yield* Effect.fork(holdLease(token));
  const exit = yield* Fiber.await(tenure);

  if (Exit.isSuccess(exit) || Cause.isInterruptedOnly(exit.cause)) {
    yield* Effect.logWarning("Lost the Discord gateway lease");

    return "again" as const;
  }

  if (Cause.failureOption(exit.cause).pipe(Option.exists(isFatal))) {
    yield* Effect.logError("Discord gateway stopped on a fatal close", { cause: exit.cause });

    return "stop" as const;
  }

  yield* Effect.logError("Discord gateway failed; waiting before trying again", {
    cause: exit.cause,
  });
  yield* Effect.sleep(DISCORD_GATEWAY_RETRY_COOLDOWN);

  return "again" as const;
});

export const ConnectDiscordGatewayRuntime = Layer.scopedDiscard(
  Effect.gen(function* () {
    const token = yield* Config.option(Config.redacted("DISCORD_CONNECT_BOT_TOKEN"));

    if (Option.isNone(token)) {
      return yield* Effect.logInfo("Discord gateway off: no Connect bot token");
    }

    yield* leadOnce(token.value).pipe(
      Effect.repeat({ while: (next) => next === "again" }),
      Effect.forkScoped,
    );
  }),
);

export const ConnectDiscordGatewayServices = Layer.mergeAll(
  DiscordGuildCache.Default,
  DiscordGatewayConnector.Default,
  DiscordRosterHooksLive.pipe(Layer.provide(BackgroundJobs.Default)),
).pipe(
  Layer.provideMerge(DiscordConnectedPeers.Default),
  Layer.provideMerge(DiscordConnect.Default),
);

export const ConnectDiscordGatewayLive = ConnectDiscordGatewayRuntime.pipe(
  Layer.provide(ConnectDiscordGatewayServices),
  Layer.catchAll((error) =>
    Layer.effectDiscard(Effect.logError("Discord gateway disabled at boot", { error })),
  ),
);
