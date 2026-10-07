import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, DiscordConnect, Slack } from "@reintersect/effect/services";
import { makeSlackStub, PosthogTest } from "@reintersect/effect/test";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import {
  CONNECTION_ID as DISCORD_CONNECTION_ID,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  INSTALLATION_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import {
  CONNECTION_ID,
  connectTestLayer,
  deliveryStates,
  HOST_PEER_ID,
  insertDeliveries,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectLapseRevoke } from "#jobs/connectLapseRevoke";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  connectTestLayer,
  Layer.succeed(Slack, Slack.make(makeSlackStub())),
  DiscordConnect.Default,
  AgentEnvironmentEncryption.Default.pipe(
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
        ),
      ),
    ),
  ),
);

const discordTestLayer = Layer.mergeAll(
  DiscordDeliveryTestLayer,
  Layer.succeed(Slack, Slack.make(makeSlackStub())),
);

const minutesFromNow = (minutes: number) => new Date(NOW + minutes * 60_000);

const lapsedDiscordPeer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* setupDiscordConnection("launch");

  yield* db.teamConnectionPeer.update({
    where: { id: DISCORD_PEER_ID },
    data: {
      status: "paused",
      statusReason: "discord_missing_permissions",
      pausedUntil: new Date(DISCORD_TEST_NOW - 60_000),
    },
  });

  return seeded;
});

const discordState = Effect.gen(function* () {
  const db = yield* PrismaService;

  const peer = yield* loadPeer(DISCORD_PEER_ID);
  const installation = yield* db.connectChatInstallation.findUniqueOrThrow({
    where: { id: INSTALLATION_ID },
    select: { status: true },
  });
  const secret = yield* db.connectChatPeerSecret.findUnique({ where: { peerId: DISCORD_PEER_ID } });

  return { peer, installation, secret };
});

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.teamConnection.update({
    where: { id: CONNECTION_ID },
    data: { createdByMemberId: BRUNO_MEMBER_ID },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: TARGET_PEER_ID },
    data: { status: "paused", statusReason: "token_revoked", pausedUntil: minutesFromNow(-1) },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: HOST_PEER_ID },
    data: {
      status: "paused",
      statusReason: "subscription_lapsed",
      pausedUntil: minutesFromNow(-1),
    },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: SLACK_PEER_ID },
    data: { status: "paused", statusReason: "token_revoked", pausedUntil: minutesFromNow(60) },
  });
  yield* insertDeliveries(TARGET_PEER_ID, [
    { sourceRowId: "pending-1" },
    { sourceRowId: "pending-2" },
  ]);
  yield* insertDeliveries(SLACK_PEER_ID, [{ sourceRowId: "pending-slack" }]);
});

const disconnectedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "circle_connection_disconnected");
});

describe("ConnectLapseRevoke", () => {
  it.effect("revokes a peer whose 30-day pause ran out and cancels its pending rows", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());

      const target = yield* loadPeer(TARGET_PEER_ID);
      const rows = yield* deliveryStates(TARGET_PEER_ID);

      expect(target).toMatchObject({ status: "revoked", pausedUntil: null });
      expect(Array.map(rows, ({ state }) => state)).toEqual(["cancelled", "cancelled"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("freezes the roster of a chat peer whose pause ran out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { pausedUntil: minutesFromNow(-1) },
      });
      yield* ConnectLapseRevoke.run({}, Option.none());

      const slack = yield* loadPeer(SLACK_PEER_ID);
      const target = yield* loadPeer(TARGET_PEER_ID);

      expect(slack).toMatchObject({ status: "revoked", rosterFrozenAt: new Date(NOW) });
      expect(target).toMatchObject({ status: "revoked", rosterFrozenAt: null });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the host and peers still inside their pause window untouched", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());

      const host = yield* loadPeer(HOST_PEER_ID);
      const slack = yield* loadPeer(SLACK_PEER_ID);
      const slackRows = yield* deliveryStates(SLACK_PEER_ID);

      expect(host.status, "the host circle stays live").toBe("paused");
      expect(slack.status).toBe("paused");
      expect(Array.map(slackRows, ({ state }) => state)).toEqual(["pending"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures the disconnect once across repeated runs", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* ConnectLapseRevoke.run({}, Option.none());
      yield* ConnectLapseRevoke.run({}, Option.none());

      const events = yield* disconnectedEvents;

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        target_connection_id: CONNECTION_ID,
        by: "host",
        peer_kind: "reintersect",
        reason: "lapse",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("releases the webhook, roster and server of a Discord peer whose pause ran out", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel, guild, bot } = yield* lapsedDiscordPeer;

      yield* ConnectLapseRevoke.run({}, Option.none());

      const { peer, installation, secret } = yield* discordState;
      const members = yield* emulator.members(guild.id);

      expect(peer).toMatchObject({ status: "revoked", rosterFrozenAt: new Date(DISCORD_TEST_NOW) });
      expect(yield* emulator.webhooks(channel.id)).toEqual([]);
      expect(secret).toBeNull();
      expect(Array.map(members, ({ userId }) => userId)).not.toContain(bot.userId);
      expect(installation.status).toBe("revoked");
    }).pipe(Effect.provide(discordTestLayer)),
  );

  it.effect("stays in the Discord server while another channel there still uses it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channels, guild, bot } = yield* lapsedDiscordPeer;

      yield* db.teamConnectionPeer.create({
        data: {
          id: "discord-news-peer",
          connectionId: DISCORD_CONNECTION_ID,
          kind: "discord",
          role: "peer",
          status: "active",
          chatInstallationId: INSTALLATION_ID,
          chatChannelId: channels.news.id,
          chatChannelName: channels.news.name,
          chatChannelKind: "announcement",
          displayName: "#news",
        },
      });
      yield* ConnectLapseRevoke.run({}, Option.none());

      const { peer, installation, secret } = yield* discordState;
      const members = yield* emulator.members(guild.id);

      expect(peer.status).toBe("revoked");
      expect(secret).toBeNull();
      expect(Array.map(members, ({ userId }) => userId)).toContain(bot.userId);
      expect(installation.status).toBe("active");
    }).pipe(Effect.provide(discordTestLayer)),
  );
});
