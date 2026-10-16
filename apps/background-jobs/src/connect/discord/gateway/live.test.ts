import type { StubConnection } from "#connect/discord/gateway/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { msToSnowflake } from "@reintersect/discord-export";
import { DiscordApi, RedisClientService } from "@reintersect/effect/services";
import { DiscordGatewayConnector } from "@reintersect/effect/services/discordGateway";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
  DiscordGatewayEmulator,
  seedDiscordEmulatorGuild,
} from "@reintersect/effect/test/discordEmulator";
import { Array, DateTime, Effect, Exit, Layer, Option, Queue, Scope } from "effect";
import {
  CONNECT_DISCORD_SESSION_KEY,
  discordIdentifiesKey,
} from "#connect/discord/gateway/session";
import {
  DISCORD_PEER_ID,
  GATEWAY_FLOW_TIMEOUT,
  GatewaySocketTestBase,
  GatewayTestBase,
  gatewayRuntime,
  HOST_PEER_ID,
  INSTALLATION_ID,
  seedDiscordConnection,
  seedMirroredMessage,
  stubConnector,
} from "#connect/discord/gateway/testFixtures";

const { GatewayDispatchEvents: Events, ChannelType } = DiscordApi;

const TOKEN = Option.some(DISCORD_EMULATOR_CONNECT_APP.botToken);

const SESSION = {
  sessionId: "handed-over",
  resumeURL: "wss://gateway.discord.test",
  sequence: 41,
  shardCount: 1,
  shardId: 0,
};

const QUIET_PERIOD = "500 millis";

const connectOne = Effect.gen(function* () {
  const connections = yield* Queue.unbounded<StubConnection>();

  yield* Layer.build(
    gatewayRuntime({ connector: stubConnector("solo", connections), token: TOKEN }),
  );

  return yield* Queue.take(connections);
});

const seededGuild = Effect.gen(function* () {
  const seeded = yield* seedDiscordEmulatorGuild;

  yield* seedDiscordConnection({
    guildId: seeded.guild.id,
    channelId: seeded.channels.launch.id,
  });

  return seeded;
});

const storedEvents = Effect.flatMap(PrismaService, (db) =>
  db.connectChatEvent.findMany({
    where: { provider: "discord" },
    orderBy: { receivedAt: "asc" },
    select: { id: true, installationId: true, payload: true },
  }),
);

const storedDeliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findMany({
    orderBy: { id: "asc" },
    select: {
      op: true,
      objectKind: true,
      sourceRowId: true,
      sourceRootId: true,
      sourcePeerId: true,
      targetPeerId: true,
      externalEventId: true,
    },
  }),
);

const discordPeer = Effect.flatMap(PrismaService, (db) =>
  db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: DISCORD_PEER_ID },
    select: { status: true, statusReason: true, pausedUntil: true },
  }),
);

const messageCreate = (overrides: Record<string, unknown>) => ({
  t: Events.MessageCreate,
  s: 3,
  d: {
    type: 0,
    content: "Can we ship?",
    author: { id: "500", username: "grace" },
    ...overrides,
  },
});

describe("ConnectDiscordGatewayRuntime", () => {
  it.live(
    "stays off without a bot token",
    () =>
      Effect.gen(function* () {
        const connections = yield* Queue.unbounded<StubConnection>();

        yield* seededGuild;
        yield* Layer.build(
          gatewayRuntime({
            connector: stubConnector("solo", connections),
            token: Option.none(),
          }),
        );
        yield* Effect.sleep(QUIET_PERIOD);

        expect(yield* Queue.size(connections)).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "runs the gateway on one lease holder and hands the session to the next",
    () =>
      Effect.gen(function* () {
        const connections = yield* Queue.unbounded<StubConnection>();
        const scopes = { a: yield* Scope.make(), b: yield* Scope.make() };

        yield* seededGuild;
        yield* Layer.buildWithScope(
          gatewayRuntime({ connector: stubConnector("a", connections), token: TOKEN }),
          scopes.a,
        );
        yield* Layer.buildWithScope(
          gatewayRuntime({ connector: stubConnector("b", connections), token: TOKEN }),
          scopes.b,
        );

        const first = yield* Queue.take(connections);

        yield* first.session.save(Option.some(SESSION));
        yield* Effect.sleep(QUIET_PERIOD);

        const waiting = yield* Queue.size(connections);

        yield* Scope.close(first.contender === "a" ? scopes.a : scopes.b, Exit.void);

        const second = yield* Queue.take(connections);
        const handedOver = yield* second.session.load;

        yield* Scope.close(second.contender === "a" ? scopes.a : scopes.b, Exit.void);

        expect(waiting).toBe(0);
        expect(second.contender).not.toBe(first.contender);
        expect(handedOver).toStrictEqual(Option.some(SESSION));
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "stores a message once and queues it for the host, resolving threads to the channel",
    () =>
      Effect.gen(function* () {
        const { guild, channels } = yield* seededGuild;

        const connection = yield* connectOne;
        const post = messageCreate({
          id: "1300000000000000001",
          channel_id: channels.launch.id,
          guild_id: guild.id,
        });
        const thread = {
          t: Events.ThreadCreate,
          s: 4,
          d: {
            id: "1300000000000000001",
            guild_id: guild.id,
            parent_id: channels.launch.id,
            type: ChannelType.PublicThread,
            name: "Ship it",
          },
        };
        const reply = messageCreate({
          id: "1300000000000000002",
          channel_id: "1300000000000000001",
          guild_id: guild.id,
        });

        yield* connection.push(post);
        yield* connection.push(post);
        yield* connection.push(thread);
        yield* connection.push(reply);

        const events = yield* storedEvents;
        const deliveries = yield* storedDeliveries;

        expect(Array.map(events, ({ id }) => id)).toStrictEqual([
          "d:create:1300000000000000001",
          "d:thread_create:1300000000000000001",
          "d:create:1300000000000000002",
        ]);
        expect(events[0]).toStrictEqual({
          id: "d:create:1300000000000000001",
          installationId: INSTALLATION_ID,
          payload: {
            type: "discord_dispatch",
            t: Events.MessageCreate,
            guild_id: guild.id,
            d: post.d,
          },
        });
        expect(deliveries).toStrictEqual([
          {
            op: "insert",
            objectKind: "post",
            sourceRowId: "1300000000000000001",
            sourceRootId: "1300000000000000001",
            sourcePeerId: DISCORD_PEER_ID,
            targetPeerId: HOST_PEER_ID,
            externalEventId: "d:create:1300000000000000001",
          },
          {
            op: "update",
            objectKind: "post",
            sourceRowId: "1300000000000000001",
            sourceRootId: "1300000000000000001",
            sourcePeerId: DISCORD_PEER_ID,
            targetPeerId: HOST_PEER_ID,
            externalEventId: "d:thread_create:1300000000000000001",
          },
          {
            op: "insert",
            objectKind: "reply",
            sourceRowId: "1300000000000000002",
            sourceRootId: "1300000000000000001",
            sourcePeerId: DISCORD_PEER_ID,
            targetPeerId: HOST_PEER_ID,
            externalEventId: "d:create:1300000000000000002",
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "ignores other channels and other bots",
    () =>
      Effect.gen(function* () {
        const { guild, channels } = yield* seededGuild;

        const connection = yield* connectOne;

        yield* connection.push(
          messageCreate({
            id: "1300000000000000003",
            channel_id: channels.news.id,
            guild_id: guild.id,
          }),
        );
        yield* connection.push(
          messageCreate({
            id: "1300000000000000004",
            channel_id: channels.launch.id,
            guild_id: guild.id,
            author: { id: DISCORD_EMULATOR_CONNECT_APP.clientId, bot: true },
          }),
        );

        expect(yield* storedEvents).toStrictEqual([]);
        expect(yield* storedDeliveries).toStrictEqual([]);
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "revokes the installation when the server removes the bot, not on an outage",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { guild } = yield* seededGuild;
        const connection = yield* connectOne;

        yield* connection.push({
          t: Events.GuildDelete,
          s: 5,
          d: { id: guild.id, unavailable: true },
        });

        const during = yield* discordPeer;

        yield* connection.push({ t: Events.GuildDelete, s: 6, d: { id: guild.id } });

        const installation = yield* db.connectChatInstallation.findUniqueOrThrow({
          where: { id: INSTALLATION_ID },
          select: { status: true },
        });

        expect(during.status).toBe("active");
        expect(installation.status).toBe("revoked");
        expect(yield* discordPeer).toMatchObject({
          status: "paused",
          statusReason: "guild_removed",
        });
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "pauses the peer when its channel is deleted",
    () =>
      Effect.gen(function* () {
        const { guild, channels } = yield* seededGuild;

        const connection = yield* connectOne;

        yield* connection.push({
          t: Events.ChannelDelete,
          s: 5,
          d: { id: channels.news.id, guild_id: guild.id, type: ChannelType.GuildAnnouncement },
        });

        const unrelated = yield* discordPeer;

        yield* connection.push({
          t: Events.ChannelDelete,
          s: 6,
          d: { id: channels.launch.id, guild_id: guild.id, type: ChannelType.GuildText },
        });

        expect(unrelated.status).toBe("active");
        expect(yield* discordPeer).toMatchObject({
          status: "paused",
          statusReason: "channel_deleted",
        });
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "catches up after a fresh identify: missed posts, edits and deletes",
    () =>
      Effect.gen(function* () {
        const emulator = yield* DiscordEmulator;
        const redis = yield* RedisClientService;

        const { guild, people, channels } = yield* seedDiscordEmulatorGuild;
        const now = yield* DateTime.now;

        yield* seedDiscordConnection({
          guildId: guild.id,
          channelId: channels.launch.id,
          cursorMessageId: msToSnowflake(DateTime.toEpochMillis(now) - 60_000),
        });

        const kept = yield* emulator.post({
          as: people.grace.id,
          channelId: channels.launch.id,
          content: "Can we ship?",
        });
        const edited = yield* emulator.post({
          as: people.linus.id,
          channelId: channels.launch.id,
          content: "Draft",
        });
        const removed = yield* emulator.post({
          as: people.linus.id,
          channelId: channels.launch.id,
          content: "Oops",
        });

        yield* seedMirroredMessage(edited.id);
        yield* seedMirroredMessage(removed.id);
        yield* emulator.edit({
          channelId: channels.launch.id,
          messageId: edited.id,
          content: "Final",
        });
        yield* emulator.remove({ channelId: channels.launch.id, messageId: removed.id });

        const connection = yield* connectOne;

        yield* connection.push({
          t: Events.Ready,
          s: 1,
          d: { session_id: "fresh", user: { id: DISCORD_EMULATOR_CONNECT_APP.clientId } },
        });

        const events = yield* storedEvents.pipe(
          Effect.delay("100 millis"),
          Effect.repeat({ until: (stored) => stored.length >= 4 }),
          Effect.timeout("20 seconds"),
        );
        const identifies = yield* redis.get(
          discordIdentifiesKey(DateTime.formatIsoDateUtc(yield* DateTime.now)),
        );

        const ids = Array.map(events, ({ id }) => id);

        expect(ids).toHaveLength(4);
        expect(ids).toEqual(
          expect.arrayContaining([
            `d:create:${kept.id}`,
            `d:create:${edited.id}`,
            `d:delete:${removed.id}`,
            expect.stringMatching(new RegExp(`^d:refresh:${edited.id}:`)),
          ]),
        );
        expect(events).toContainEqual(
          expect.objectContaining({
            id: `d:create:${kept.id}`,
            payload: expect.objectContaining({
              t: Events.MessageCreate,
              guild_id: guild.id,
              d: expect.objectContaining({
                id: kept.id,
                channel_id: channels.launch.id,
                content: "Can we ship?",
                reintersect_catch_up: true,
              }),
            }),
          }),
        );
        expect(identifies).toBe("1");
      }).pipe(Effect.scoped, Effect.provide(GatewayTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );

  it.live(
    "carries a live post from the gateway socket into the outbox",
    () =>
      Effect.gen(function* () {
        const emulator = yield* DiscordEmulator;
        const gateway = yield* DiscordGatewayEmulator;

        const redis = yield* RedisClientService;

        const { guild, people, channels } = yield* seededGuild;
        const runtime = yield* Scope.make();

        yield* Layer.buildWithScope(
          gatewayRuntime({
            connector: DiscordGatewayConnector.DefaultWithoutDependencies,
            token: TOKEN,
          }),
          runtime,
        );
        yield* gateway.until(({ sessions }) => sessions.length === 1);

        const posted = yield* emulator.post({
          as: people.grace.id,
          channelId: channels.launch.id,
          content: "Can we ship?",
        });
        const events = yield* storedEvents.pipe(
          Effect.delay("100 millis"),
          Effect.repeat({ until: (stored) => stored.length >= 1 }),
          Effect.timeout("20 seconds"),
        );

        expect(events).toMatchObject([
          {
            id: `d:create:${posted.id}`,
            payload: {
              type: "discord_dispatch",
              t: Events.MessageCreate,
              guild_id: guild.id,
              d: { id: posted.id, content: "Can we ship?", author: { id: people.grace.id } },
            },
          },
        ]);
        expect(yield* storedDeliveries).toMatchObject([
          {
            op: "insert",
            objectKind: "post",
            sourceRowId: posted.id,
            sourceRootId: posted.id,
            targetPeerId: HOST_PEER_ID,
          },
        ]);

        yield* Scope.close(runtime, Exit.void);

        const { sessions: detached } = yield* gateway.state;
        const persisted = yield* redis.get(CONNECT_DISCORD_SESSION_KEY);

        expect(detached).toMatchObject([{ connectionId: Option.none() }]);
        expect(JSON.parse(persisted ?? "null")).toMatchObject({
          sessionId: detached[0]?.id,
          sequence: detached[0]?.sequence,
        });
      }).pipe(Effect.scoped, Effect.provide(GatewaySocketTestBase)),
    GATEWAY_FLOW_TIMEOUT,
  );
});
