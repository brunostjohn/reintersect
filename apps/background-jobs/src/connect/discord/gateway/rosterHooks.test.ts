import type { DiscordRosterMember } from "#connect/discord/gateway/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  applyRosterJoin,
  CONNECT_ROSTER_SYNC_JOB_OPTIONS,
} from "@reintersect/effect/services/connect";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { DiscordRosterHooks, DiscordRosterHooksLive } from "#connect/discord/gateway/rosterHooks";
import { DISCORD_PEER_ID, seedDiscordConnection } from "#connect/discord/gateway/testFixtures";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const GUILD_ID = "100000000000000001";

const CHANNEL_ID = "100000000000000002";

const USER_ID = "100000000000000003";

const NOW = Date.parse("2026-10-05T12:00:03.000Z");

const testLayer = DiscordRosterHooksLive.pipe(
  Layer.provideMerge(Layer.mergeAll(DiscordConnectedPeers.Default, BackgroundJobsTestLayer)),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const member: DiscordRosterMember = {
  user: {
    id: USER_ID,
    username: "grace",
    globalName: Option.some("Grace Hopper"),
    avatar: Option.none(),
    bot: false,
  },
  nick: Option.none(),
  avatar: Option.none(),
  roles: [],
};

const setup = Effect.gen(function* () {
  yield* TestClock.setTime(NOW);
  yield* seedDiscordConnection({ guildId: GUILD_ID, channelId: CHANNEL_ID });
});

const scheduled = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs);

const bucketOf = (atMs: number, windowMs: number) => Math.floor(atMs / windowMs);

const memberSync = (atMs: number) => ({
  jobId: "connect-chat-roster-sync",
  payload: { peerId: DISCORD_PEER_ID, externalUserIds: [USER_ID] },
  idempotencyKey: `${DISCORD_PEER_ID}-discord-member-${USER_ID}-${bucketOf(atMs, 10_000)}`,
  options: {
    ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
    delay: (bucketOf(atMs, 10_000) + 1) * 10_000 - atMs + 2000,
  },
});

const fullSync = (atMs: number) => ({
  jobId: "connect-chat-roster-sync",
  payload: { peerId: DISCORD_PEER_ID },
  idempotencyKey: `${DISCORD_PEER_ID}-discord-full-${bucketOf(atMs, 60_000)}`,
  options: {
    ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
    delay: (bucketOf(atMs, 60_000) + 1) * 60_000 - atMs + 2000,
  },
});

describe("DiscordRosterHooksLive", () => {
  it.effect("schedules one trailing member sync per window for joins and updates", () =>
    Effect.gen(function* () {
      const hooks = yield* DiscordRosterHooks;

      yield* setup;
      yield* hooks.memberAdded({ guildId: GUILD_ID, member });
      yield* TestClock.adjust("4 seconds");
      yield* hooks.memberUpdated({ guildId: GUILD_ID, member });
      yield* TestClock.adjust("4 seconds");
      yield* hooks.memberUpdated({ guildId: GUILD_ID, member });
      yield* hooks.memberAdded({ guildId: "100000000000000009", member });

      const jobs = yield* scheduled;

      expect(jobs).toStrictEqual([memberSync(NOW), memberSync(NOW + 4000), memberSync(NOW + 8000)]);
      expect(jobs[0]?.idempotencyKey).toBe(jobs[1]?.idempotencyKey);
      expect(jobs[2]?.idempotencyKey).not.toBe(jobs[1]?.idempotencyKey);
      expect(jobs[0]?.options.delay).toBe(9000);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules full syncs on connect and when access to the channel may change", () =>
    Effect.gen(function* () {
      const hooks = yield* DiscordRosterHooks;

      yield* setup;
      yield* Effect.scoped(
        hooks.started({
          requestGuildMembers: () => Effect.void,
          guild: () => Effect.succeedNone,
        }),
      );
      yield* hooks.accessChanged({ guildId: GUILD_ID, channelId: Option.some(CHANNEL_ID) });
      yield* hooks.accessChanged({
        guildId: GUILD_ID,
        channelId: Option.some("100000000000000008"),
      });
      yield* TestClock.adjust("1 minute");
      yield* hooks.accessChanged({ guildId: GUILD_ID, channelId: Option.none() });
      yield* hooks.accessChanged({ guildId: "100000000000000009", channelId: Option.none() });

      const jobs = yield* scheduled;

      expect(jobs).toStrictEqual([fullSync(NOW), fullSync(NOW), fullSync(NOW + 60_000)]);
      expect(jobs[0]?.options.delay).toBe(59_000);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("removes a member who left the server straight away and ignores member chunks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const hooks = yield* DiscordRosterHooks;

      yield* setup;
      yield* applyRosterJoin({
        peerId: DISCORD_PEER_ID,
        member: {
          externalUserId: USER_ID,
          displayName: "Grace Hopper",
          avatarUrl: null,
          isBot: false,
        },
        at: new Date(NOW),
      });
      yield* TestClock.adjust("1 second");
      yield* hooks.membersChunk({
        guildId: GUILD_ID,
        members: [member],
        chunkIndex: 0,
        chunkCount: 1,
        nonce: Option.none(),
      });
      yield* hooks.memberRemoved({ guildId: GUILD_ID, userId: USER_ID });

      const row = yield* db.connectChannelMember.findUniqueOrThrow({
        where: { peerId_externalUserId: { peerId: DISCORD_PEER_ID, externalUserId: USER_ID } },
        select: { state: true, leftAt: true },
      });

      expect(row).toStrictEqual({ state: "left", leftAt: new Date(NOW + 1000) });
      expect(yield* scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
