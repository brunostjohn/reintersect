import type { ChatImportRow } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { restartTokenRevocations } from "#chatImport/sweepTerminal";
import { SWEEP_BATCH_SIZE, sweepTick } from "#chatImport/sweepTick";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

const liveSchedulerLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(ChatImportSchedulerLive, BackgroundJobsTestLayer),
);

interface SeedImportOptions {
  readonly id: string;
  readonly status: ChatImportRow["status"];
  readonly updatedAt: Date;
  readonly tokenEnvelope: string | null;
  readonly organizationId?: string;
  readonly activeOrganizationId?: string;
  readonly dismissedAt?: Date;
}

const seedImport = Effect.fn("test.seedTerminalImport")(function* ({
  tokenEnvelope,
  organizationId,
  ...options
}: SeedImportOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      ...options,
      organizationId: organizationId ?? REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
      private: { create: { tokenEnvelope } },
    },
  });
});

const revocation = (importId: string) => ({
  job: "finalize",
  importId,
  reason: "cancelled",
  restartKey: TICK.restartKey,
});

describe("restartTokenRevocations", () => {
  it.effect("re-schedules finalize for released imports that still hold a Slack token", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({
        id: "cancelled-lost",
        status: "cancelled",
        tokenEnvelope: "envelope",
        updatedAt: minutesAgo(45),
      });
      yield* seedImport({
        id: "dismissed-lost",
        status: "failed",
        tokenEnvelope: "envelope",
        dismissedAt: minutesAgo(50),
        updatedAt: minutesAgo(50),
      });
      yield* seedImport({
        id: "cancelled-finalizing",
        status: "cancelled",
        tokenEnvelope: "envelope",
        updatedAt: minutesAgo(5),
      });
      yield* seedImport({
        id: "cancelled-revoked",
        status: "cancelled",
        tokenEnvelope: null,
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({
        id: "failed-retryable",
        status: "failed",
        tokenEnvelope: "envelope",
        activeOrganizationId: REINTERSECT_ORG_ID,
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({
        id: "failed-after-retry",
        status: "failed",
        tokenEnvelope: "envelope",
        organizationId: SANDBOX_ORG_ID,
        activeOrganizationId: SANDBOX_ORG_ID,
        dismissedAt: minutesAgo(600),
        updatedAt: minutesAgo(90),
      });
      yield* seedImport({
        id: "active-importing",
        status: "active",
        tokenEnvelope: "envelope",
        updatedAt: minutesAgo(90),
      });

      expect(yield* restartTokenRevocations(TICK)).toBe(2);
      expect(yield* Ref.get(recorder)).toEqual([
        revocation("dismissed-lost"),
        revocation("cancelled-lost"),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys the restart by the hour so the original cancel key cannot swallow it", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const nextHour = sweepTick(NOW + 60 * 60_000);

      yield* seedImport({
        id: "cancelled-lost",
        status: "cancelled",
        tokenEnvelope: "envelope",
        updatedAt: minutesAgo(45),
      });
      yield* restartTokenRevocations(TICK);
      yield* restartTokenRevocations(sweepTick(NOW + 20 * 60_000));
      yield* restartTokenRevocations(nextHour);

      const scheduled = yield* jobs.getScheduledJobs;

      expect(Array.map(scheduled, ({ jobId, payload }) => ({ jobId, payload }))).toEqual(
        Array.replicate(
          {
            jobId: "chat-import-finalize",
            payload: { importId: "cancelled-lost", reason: "cancelled" },
          },
          3,
        ),
      );
      expect(Array.map(scheduled, ({ idempotencyKey }) => idempotencyKey)).toEqual([
        `cancelled-lost-cancelled-${TICK.restartKey}`,
        `cancelled-lost-cancelled-${TICK.restartKey}`,
        `cancelled-lost-cancelled-${nextHour.restartKey}`,
      ]);
    }).pipe(Effect.provide(liveSchedulerLayer)),
  );

  it.effect("caps one sweep at the batch size, oldest release first", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      const ids = Array.makeBy(
        SWEEP_BATCH_SIZE + 5,
        (index) => `cancelled-${String(index).padStart(3, "0")}`,
      );

      yield* db.chatImport.createMany({
        data: Array.map(ids, (id, index) => ({
          id,
          organizationId: REINTERSECT_ORG_ID,
          provider: "slack" as const,
          source: "export" as const,
          status: "cancelled" as const,
          updatedAt: minutesAgo(600 - index),
        })),
      });
      yield* db.chatImportPrivate.createMany({
        data: Array.map(ids, (importId) => ({ importId, tokenEnvelope: "envelope" })),
      });

      const restarted = yield* restartTokenRevocations(TICK);
      const calls = yield* Ref.get(recorder);

      expect(restarted).toBe(SWEEP_BATCH_SIZE);
      expect(calls).toEqual(Array.map(Array.take(ids, SWEEP_BATCH_SIZE), revocation));
    }).pipe(Effect.provide(testLayer)),
  );
});
