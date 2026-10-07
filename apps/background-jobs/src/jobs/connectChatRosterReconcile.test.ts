import type { ScheduledJob } from "#exports/services/jobScheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CONNECT_ROSTER_SYNC_JOB_OPTIONS } from "@reintersect/effect/services/connect";
import { Array, Effect, Layer, Option, Order, TestClock } from "effect";
import { ConnectChatRosterSchedulerLive } from "#connect/chat/rosterScheduler";
import {
  CONNECTION_ID,
  connectTestLayer,
  SLACK_PEER_ID,
  seedConnection,
} from "#connect/testFixtures";
import { ConnectChatRosterReconcile } from "#jobs/connectChatRosterReconcile";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");
const HOUR_BUCKET = Math.floor(NOW / 3_600_000);
const DISCORD_PEER_ID = "connect-test-discord";
const SYNCED_PEER_ID = "connect-test-synced";

const testLayer = ConnectChatRosterSchedulerLive.pipe(
  Layer.provideMerge(BackgroundJobsTestLayer),
  Layer.provideMerge(connectTestLayer),
);

const chatPeer = (id: string, kind: "slack" | "discord") => ({
  id,
  connectionId: CONNECTION_ID,
  kind,
  role: "peer" as const,
  displayName: id,
  chatChannelId: `channel-${id}`,
});

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.teamConnectionPeer.createMany({
    data: [
      { ...chatPeer(DISCORD_PEER_ID, "discord"), status: "paused" },
      { ...chatPeer(SYNCED_PEER_ID, "slack"), status: "active", rosterSyncedAt: new Date(NOW) },
      { ...chatPeer("connect-test-ended", "slack"), status: "disconnected" },
      { ...chatPeer("connect-test-invited", "slack"), status: "invited" },
      {
        ...chatPeer("connect-test-frozen", "slack"),
        status: "active",
        rosterFrozenAt: new Date(NOW),
      },
    ],
  });
});

const scheduled = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return Array.sort(
    yield* jobs.getScheduledJobs,
    Order.mapInput(Order.string, ({ idempotencyKey }: ScheduledJob) => idempotencyKey ?? ""),
  );
});

const syncJob = (peerId: string) => ({
  jobId: "connect-chat-roster-sync",
  payload: { peerId },
  idempotencyKey: `${peerId}-reconcile-${HOUR_BUCKET}`,
  options: CONNECT_ROSTER_SYNC_JOB_OPTIONS,
});

describe("ConnectChatRosterReconcile", () => {
  it.effect("schedules a sync for every live chat peer whose roster is not frozen", () =>
    Effect.gen(function* () {
      yield* setup;

      yield* ConnectChatRosterReconcile.run({ unsyncedOnly: false }, Option.none());

      expect(yield* scheduled).toStrictEqual([
        syncJob(DISCORD_PEER_ID),
        syncJob(SLACK_PEER_ID),
        syncJob(SYNCED_PEER_ID),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules only never-synced rosters for the startup sweep", () =>
    Effect.gen(function* () {
      yield* setup;

      yield* ConnectChatRosterReconcile.run({ unsyncedOnly: true }, Option.none());

      expect(yield* scheduled).toStrictEqual([syncJob(DISCORD_PEER_ID), syncJob(SLACK_PEER_ID)]);
    }).pipe(Effect.provide(testLayer)),
  );
});
