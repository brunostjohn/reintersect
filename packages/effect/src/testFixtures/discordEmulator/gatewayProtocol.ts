import type { DiscordGatewayConnection } from "#testFixtures/discordEmulator/gatewayServer";
import type {
  DiscordGatewayPublication,
  DiscordGatewayState,
} from "#testFixtures/discordEmulator/gatewaySessions";
import type { DiscordEmulatorState } from "#testFixtures/discordEmulator/types";
import { GatewayCloseCodes, GatewayDispatchEvents, GatewayOpcodes } from "discord-api-types/v10";
import { Array, Effect, Either, Match, Option, pipe, Schema, SubscriptionRef } from "effect";
import { DISCORD_EMULATOR_APPS } from "#testFixtures/discordEmulator/apps";
import { guildCreateEvent } from "#testFixtures/discordEmulator/events";
import { memberChunks } from "#testFixtures/discordEmulator/gatewayMembers";
import {
  controlFrame,
  detach,
  openSession,
  resumeSession,
  sessionOn,
} from "#testFixtures/discordEmulator/gatewaySessions";
import { findUser } from "#testFixtures/discordEmulator/state";
import { wireUser } from "#testFixtures/discordEmulator/wire";

const GATEWAY_VERSION = 10;

const IGNORED_OPCODES: ReadonlyArray<number> = [
  GatewayOpcodes.PresenceUpdate,
  GatewayOpcodes.VoiceStateUpdate,
];

const GatewayPayload = Schema.parseJson(
  Schema.Struct({ op: Schema.Number, d: Schema.optional(Schema.Unknown) }),
);

const IdentifyData = Schema.Struct({ token: Schema.String, intents: Schema.Number });

const ResumeData = Schema.Struct({
  session_id: Schema.String,
  seq: Schema.optionalWith(Schema.Number, { nullable: true, default: () => 0 }),
});

class DiscordGatewayRejection extends Schema.TaggedError<DiscordGatewayRejection>()(
  "DiscordGatewayRejection",
  { code: Schema.Number },
) {}

export interface DiscordGatewayProtocolOptions {
  readonly state: SubscriptionRef.SubscriptionRef<DiscordGatewayState>;
  readonly world: Effect.Effect<DiscordEmulatorState>;
  readonly dispatch: (publication: DiscordGatewayPublication) => Effect.Effect<void>;
}

export const makeGatewayProtocol = ({ state, world, dispatch }: DiscordGatewayProtocolOptions) => {
  const drop = (connection: DiscordGatewayConnection, code: number) =>
    Effect.zipRight(
      SubscriptionRef.update(state, (current) => detach(current, connection.id)),
      connection.close(code),
    );

  const identify = Effect.fn("discordGatewayEmulator.identify")(function* (
    connection: DiscordGatewayConnection,
    data: unknown,
  ) {
    const { token, intents } = yield* Schema.decodeUnknown(IdentifyData)(data);

    const rejection = yield* SubscriptionRef.modify(state, (current) => [
      current.identifyRejection,
      { ...current, identifyRejection: Option.none() },
    ]);

    yield* Effect.transposeMapOption(rejection, (code) => new DiscordGatewayRejection({ code }));

    const app = yield* Array.findFirst(
      DISCORD_EMULATOR_APPS,
      ({ botToken }) => botToken === token,
    ).pipe(
      Effect.mapError(
        () => new DiscordGatewayRejection({ code: GatewayCloseCodes.AuthenticationFailed }),
      ),
    );
    const emulated = yield* world;
    const sessionId = yield* SubscriptionRef.modify(state, (current) =>
      Option.match(sessionOn(current, connection.id), {
        onNone: () =>
          pipe(
            openSession(current, { connectionId: connection.id, botUserId: app.clientId, intents }),
            ([id, opened]) => [Option.some(id), opened] as const,
          ),
        onSome: () => [Option.none<string>(), current] as const,
      }),
    ).pipe(
      Effect.flatten,
      Effect.mapError(
        () => new DiscordGatewayRejection({ code: GatewayCloseCodes.AlreadyAuthenticated }),
      ),
    );

    const guilds = Array.filter(emulated.guilds, (guild) =>
      Array.some(
        emulated.members,
        ({ guildId, userId }) => guildId === guild.id && userId === app.clientId,
      ),
    );

    yield* dispatch({
      sessionId,
      type: GatewayDispatchEvents.Ready,
      data: {
        v: GATEWAY_VERSION,
        user: Either.getOrUndefined(Either.map(findUser(emulated, app.clientId), wireUser)),
        guilds: Array.map(guilds, ({ id }) => ({ id, unavailable: true })),
        session_id: sessionId,
        resume_gateway_url: Option.getOrUndefined(emulated.gatewayUrl),
        shard: [0, 1],
        application: { id: app.clientId, flags: 0 },
      },
    });
    yield* Effect.forEach(
      guilds,
      (guild) =>
        dispatch({
          sessionId,
          ...guildCreateEvent({ state: emulated, guild, botUserId: app.clientId }),
        }),
      { discard: true },
    );
  });

  const resume = Effect.fn("discordGatewayEmulator.resume")(function* (
    connection: DiscordGatewayConnection,
    data: unknown,
  ) {
    const { session_id: sessionId, seq: sequence } = yield* Schema.decodeUnknown(ResumeData)(data);

    const missed = yield* SubscriptionRef.modify(state, (current) =>
      resumeSession(current, { connectionId: connection.id, sessionId, sequence }),
    );

    yield* Option.match(missed, {
      onNone: () => connection.send(controlFrame(GatewayOpcodes.InvalidSession, false)),
      onSome: (frames) =>
        Effect.zipRight(
          Effect.forEach(frames, (frame) => connection.send(frame), { discard: true }),
          dispatch({ sessionId, type: GatewayDispatchEvents.Resumed, data: {} }),
        ),
    });
  });

  const requestMembers = Effect.fn("discordGatewayEmulator.requestMembers")(function* (
    connection: DiscordGatewayConnection,
    data: unknown,
  ) {
    const current = yield* SubscriptionRef.get(state);

    const session = yield* sessionOn(current, connection.id).pipe(
      Effect.mapError(
        () => new DiscordGatewayRejection({ code: GatewayCloseCodes.NotAuthenticated }),
      ),
    );
    const chunks = yield* Effect.flatMap(world, (emulated) => memberChunks(emulated, data));

    yield* Effect.forEach(
      chunks,
      (chunk) =>
        dispatch({
          sessionId: session.id,
          type: GatewayDispatchEvents.GuildMembersChunk,
          data: chunk,
        }),
      { discard: true },
    );
  });

  const receive = Effect.fn("discordGatewayEmulator.receive")(
    function* (connection: DiscordGatewayConnection, text: string) {
      const { op, d } = yield* Schema.decodeUnknown(GatewayPayload)(text);

      yield* SubscriptionRef.update(state, (current) => ({
        ...current,
        received: Array.append(current.received, { connectionId: connection.id, op, data: d }),
      }));
      yield* Match.value(op).pipe(
        Match.when(GatewayOpcodes.Heartbeat, () =>
          Effect.flatMap(SubscriptionRef.get(state), ({ heartbeatAcks }) =>
            Effect.when(
              connection.send(controlFrame(GatewayOpcodes.HeartbeatAck, null)),
              () => heartbeatAcks,
            ),
          ),
        ),
        Match.when(GatewayOpcodes.Identify, () => identify(connection, d)),
        Match.when(GatewayOpcodes.Resume, () => resume(connection, d)),
        Match.when(GatewayOpcodes.RequestGuildMembers, () => requestMembers(connection, d)),
        Match.when(
          (other) => Array.contains(IGNORED_OPCODES, other),
          () => Effect.void,
        ),
        Match.orElse(() =>
          Effect.fail(new DiscordGatewayRejection({ code: GatewayCloseCodes.UnknownOpcode })),
        ),
      );
    },
    (effect, connection) =>
      Effect.catchTags(effect, {
        ParseError: () => drop(connection, GatewayCloseCodes.DecodeError),
        DiscordGatewayRejection: ({ code }) => drop(connection, code),
      }),
  );

  return { receive, drop };
};
