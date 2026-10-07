import type { DiscordEmulatorOverwriteSeed } from "@reintersect/effect/test/discordEmulator";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, DiscordApi, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
  DiscordEmulatorTestLayer,
  seedDiscordEmulatorGuild,
} from "@reintersect/effect/test/discordEmulator";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Order, TestClock } from "effect";
import { syncChatRoster } from "#connect/chat/roster";
import { ChatRosterSyncOutcome } from "#connect/chat/rosterTypes";
import { DISCORD_PEER_ID, seedDiscordConnection } from "#connect/discord/gateway/testFixtures";

const { PermissionFlagsBits } = DiscordApi;

const NOW = Date.parse("2026-10-05T12:00:00.000Z");

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  DiscordEmulatorTestLayer,
  EncryptionLayer,
  Layer.succeed(Slack, Slack.make(makeSlackStub())),
);

const sync = (externalUserIds?: ReadonlyArray<string>) =>
  syncChatRoster({
    peerId: DISCORD_PEER_ID,
    externalUserIds: Option.fromNullable(externalUserIds),
  });

const roster = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.connectChannelMember.findMany({
    where: { peerId: DISCORD_PEER_ID },
    select: { displayName: true, state: true, isBot: true },
  });

  return Array.sort(
    Array.map(
      rows,
      ({ displayName, state, isBot }) => `${displayName}:${state}${isBot ? ":bot" : ""}`,
    ),
    Order.string,
  );
});

const rosterPeer = Effect.flatMap(PrismaService, (db) =>
  db.teamConnectionPeer.findUniqueOrThrow({
    where: { id: DISCORD_PEER_ID },
    select: { rosterCount: true, rosterSyncedAt: true },
  }),
);

const connectLaunch = Effect.gen(function* () {
  const seeded = yield* seedDiscordEmulatorGuild;

  yield* TestClock.setTime(NOW);
  yield* seedDiscordConnection({ guildId: seeded.guild.id, channelId: seeded.channels.launch.id });

  return seeded;
});

const connectCrewRoom = Effect.gen(function* () {
  const emulator = yield* DiscordEmulator;

  const seeded = yield* seedDiscordEmulatorGuild;
  const guildId = seeded.guild.id;
  const crew = yield* emulator.seedRole({ guildId, name: "Crew" });
  const admins = yield* emulator.seedRole({
    guildId,
    name: "Admins",
    permissions: PermissionFlagsBits.Administrator,
  });
  const mae = yield* emulator.seedMember({ guildId, username: "mae", roleIds: [crew.id] });
  const hedy = yield* emulator.seedMember({ guildId, username: "hedy", roleIds: [crew.id] });
  const crewOnly = [
    { id: guildId, type: "role", deny: PermissionFlagsBits.ViewChannel },
    { id: crew.id, type: "role", allow: PermissionFlagsBits.ViewChannel },
    {
      id: DISCORD_EMULATOR_CONNECT_APP.clientId,
      type: "member",
      allow: PermissionFlagsBits.ViewChannel,
    },
  ] satisfies ReadonlyArray<DiscordEmulatorOverwriteSeed>;
  const room = yield* emulator.seedChannel({
    guildId,
    name: "crew",
    overwrites: [
      ...crewOnly,
      { id: hedy.id, type: "member", deny: PermissionFlagsBits.ViewChannel },
    ],
  });

  yield* emulator.updateMember({ guildId, userId: seeded.people.linus.id, roleIds: [admins.id] });
  yield* TestClock.setTime(NOW);
  yield* seedDiscordConnection({ guildId, channelId: room.id });

  return { guildId, room, crewOnly, mae, hedy };
});

describe("syncChatRoster for a Discord channel", () => {
  it.effect("keeps exactly the people whose roles and overwrites let them see the channel", () =>
    Effect.gen(function* () {
      yield* connectCrewRoom;

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 4, joined: 4, left: 0 }),
      );
      expect(yield* roster).toStrictEqual([
        "Ada Lovelace:present",
        "Reintersect:present:bot",
        "linus:present",
        "mae:present",
      ]);
      expect(yield* rosterPeer).toStrictEqual({ rosterCount: 3, rosterSyncedAt: new Date(NOW) });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks people who lost sight of the channel as left on the next full sync", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guildId, room, crewOnly, mae } = yield* connectCrewRoom;

      yield* sync();
      yield* emulator.setOverwrites({ channelId: room.id, overwrites: crewOnly });
      yield* emulator.updateMember({ guildId, userId: mae.id, roleIds: [] });
      yield* TestClock.adjust("1 hour");

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 4, joined: 1, left: 1 }),
      );
      expect(yield* roster).toStrictEqual([
        "Ada Lovelace:present",
        "Reintersect:present:bot",
        "hedy:present",
        "linus:present",
        "mae:left",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pages past the first thousand members of a big server", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const seeded = yield* connectLaunch;

      yield* Effect.forEach(
        Array.range(1, 1000),
        (index) => emulator.seedMember({ guildId: seeded.guild.id, username: `member-${index}` }),
        { discard: true },
      );

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 1004, joined: 1004, left: 0 }),
      );
      expect((yield* rosterPeer).rosterCount).toBe(1003);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("refreshes only the named people: joins, renames and leavers", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guild, people } = yield* connectLaunch;

      yield* sync();
      yield* TestClock.adjust("1 minute");

      const katherine = yield* emulator.seedMember({
        guildId: guild.id,
        username: "katherine",
        globalName: "Katherine Johnson",
      });

      yield* emulator.updateMember({ guildId: guild.id, userId: people.grace.id, nick: "Amazing" });
      yield* emulator.leave({ guildId: guild.id, userId: people.linus.id });

      const outcome = yield* sync([katherine.id, people.grace.id, people.linus.id, katherine.id]);

      expect(outcome).toStrictEqual(ChatRosterSyncOutcome.Refreshed({ present: 2, absent: 1 }));
      expect(yield* roster).toStrictEqual([
        "Ada Lovelace:present",
        "Amazing:present",
        "Katherine Johnson:present",
        "Reintersect:present:bot",
        "linus:left",
      ]);
      expect((yield* rosterPeer).rosterCount).toBe(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("removes a named person a member overwrite now hides the channel from", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels, people } = yield* connectLaunch;

      yield* sync();
      yield* emulator.setOverwrites({
        channelId: channels.launch.id,
        overwrites: [
          { id: people.grace.id, type: "member", deny: PermissionFlagsBits.ViewChannel },
        ],
      });
      yield* TestClock.adjust("1 minute");

      expect(yield* sync([people.grace.id])).toStrictEqual(
        ChatRosterSyncOutcome.Refreshed({ present: 0, absent: 1 }),
      );
      expect(yield* roster).toContain("Grace Hopper:left");
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("syncChatRoster for a Discord channel skips or fails", () => {
  it.effect("fails on a long rate limit so the queue retries the sync later", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* connectLaunch;
      yield* emulator.failNext({ status: 429, retryAfterSeconds: 120, path: /\/members$/ });

      const failure = yield* Effect.flip(sync());

      expect(failure).toMatchObject({
        _tag: "DiscordRequestError",
        operation: "guildMembers",
        reason: "rateLimited",
      });
      expect((yield* rosterPeer).rosterSyncedAt).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("a server that no longer lets the bot read its members", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* connectLaunch;
      yield* emulator.failNext({ status: 403, code: 50_001, path: /\/members$/ });

      expect(yield* sync()).toStrictEqual(
        ChatRosterSyncOutcome.Skipped({ reason: "discord_unavailable" }),
      );
      expect(yield* roster).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("a frozen roster", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* connectLaunch;
      yield* db.teamConnectionPeer.update({
        where: { id: DISCORD_PEER_ID },
        data: { rosterFrozenAt: new Date(NOW) },
      });

      expect(yield* sync()).toStrictEqual(
        ChatRosterSyncOutcome.Skipped({ reason: "roster_frozen" }),
      );
      expect(yield* roster).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
