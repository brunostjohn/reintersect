import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AgentEnvironmentEncryption,
  AiObservabilityDisabled,
  AnalyticsService,
  AppSecretsEncryption,
  PosthogService,
  WebPages,
} from "@reintersect/effect/services";
import { RedisTestLayer, UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Deferred, Effect, Fiber, Layer, Ref } from "effect";
import { beforeEach, vi } from "vitest";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MemoryScheduling } from "#memory/scheduling";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { GithubCoding } from "#services/githubCoding";
import { PageRender } from "#services/pageRender";
import { SearchSyncScheduler } from "#services/searchSync";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { controlBackfill } from "./control";
import { startItem } from "./processing";
import { runBackfill } from "./runtime";
import { BackfillScheduling } from "./scheduling";
import { BackfillItemFailed, BackfillQueueUnavailable, type ProcessBackfillOptions } from "./types";

const fakes = vi.hoisted(() => ({ process: vi.fn(), discover: vi.fn() }));

vi.mock("./registry", async () => {
  const { Effect: E } = await import("effect");

  return {
    findBackfill: () =>
      E.succeed({
        id: "runtime-test",
        version: 1,
        maxConcurrency: 2,
        process: fakes.process,
        discover: fakes.discover,
      }),
  };
});

const dependencies = Layer.mergeAll(
  createAllDbsLayer({ seed: false }),
  RedisTestLayer,
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(AgentEnvironmentEncryption, {} as never),
  Layer.succeed(AppSecretsEncryption, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(WebPages, {} as never),
  Layer.succeed(MemoryScheduling, {} as never),
  Layer.succeed(CodingEnvironmentVariables, {} as never),
  Layer.succeed(GithubCoding, {} as never),
  Layer.succeed(SearchSyncScheduler, {} as never),
  Layer.succeed(PageRender, {} as never),
  Layer.succeed(BackgroundJobs, {} as never),
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(HttpClient.HttpClient, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(BackfillScheduling, { schedule: () => Effect.void }),
  AiObservabilityDisabled,
  MemoryRepositoryAccessAllowAll,
  TypeSafeUnconfiguredTestLayer,
  UserModelCredentialsTestLayer,
);

interface SeedOptions {
  readonly status?: "running" | "pausing" | "cancelling";
  readonly items?: ReadonlyArray<{
    readonly id: string;
    readonly status: "pending" | "running" | "waiting";
    readonly checkpoint?: { readonly step: number };
  }>;
}

const seedRun = Effect.fn("test.backfill.seedRuntime")(function* (options: SeedOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const now = new Date(yield* Clock.currentTimeMillis);

  return yield* db.backfillRun.create({
    data: {
      id,
      definitionId: "runtime-test",
      definitionVersion: 1,
      mode: "execute",
      status: options.status ?? "running",
      scopeKind: "all",
      workspaceIds: [],
      parameters: {},
      cutoff: now,
      discoveryComplete: true,
      concurrency: 2,
      itemsPerMinute: 60,
      requestedBy: "operator@example.test",
      requestId: id,
      requestFingerprint: id,
      activeKey: id,
      items: {
        create: (
          options.items ?? [
            { id: createId(), status: "pending", checkpoint: undefined },
            { id: createId(), status: "pending", checkpoint: undefined },
          ]
        ).map((item) => ({
          id: item.id,
          key: item.id,
          status: item.status,
          target: { kind: "record", id: item.id, workspaceIds: [], attributes: {} },
          workspaceIds: [],
          checkpoint: item.checkpoint,
          startedAt: item.status === "pending" ? null : now,
          attempt: item.status === "pending" ? 0 : 1,
        })),
      },
    },
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  fakes.process.mockImplementation(() => Effect.succeed({ status: "succeeded" }));
});

describe("Backfill Central runtime", () => {
  it.scopedLive(
    "drains persisted checkpoints before pausing, then resumes pending records",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const activeId = createId();
        const pendingId = createId();
        const run = yield* seedRun({
          status: "pausing",
          items: [
            { id: activeId, status: "waiting", checkpoint: { step: 7 } },
            { id: pendingId, status: "pending" },
          ],
        });

        yield* runBackfill(run.id);

        expect(fakes.process).toHaveBeenCalledTimes(1);
        expect(fakes.process).toHaveBeenCalledWith(
          expect.objectContaining({
            itemId: activeId,
            checkpoint: { step: 7 },
          }),
        );
        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "paused",
          activeKey: run.activeKey,
        });
        expect(
          yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: pendingId } }),
        ).toMatchObject({
          status: "pending",
          attempt: 0,
        });

        yield* controlBackfill({
          request: { runId: run.id, action: "resume" },
          actor: "operator@example.test",
        });
        yield* runBackfill(run.id);

        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "completed",
          activeKey: null,
        });
        expect(fakes.process).toHaveBeenCalledTimes(2);
        expect(fakes.discover).not.toHaveBeenCalled();
      }).pipe(Effect.provide(dependencies)),
    { timeout: 120_000 },
  );

  it.scopedLive(
    "finishes admitted records and cancels only records that have not started",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const activeId = createId();
        const pendingId = createId();
        const run = yield* seedRun({
          status: "cancelling",
          items: [
            { id: activeId, status: "running" },
            { id: pendingId, status: "pending" },
          ],
        });

        yield* runBackfill(run.id);

        expect(fakes.process).toHaveBeenCalledTimes(1);
        expect(
          yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: activeId } }),
        ).toMatchObject({ status: "succeeded" });
        expect(
          yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: pendingId } }),
        ).toMatchObject({ status: "cancelled", attempt: 0 });
        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "cancelled",
          activeKey: null,
        });
      }).pipe(Effect.provide(dependencies)),
    { timeout: 120_000 },
  );

  it.scopedLive(
    "honors admission spacing and stops queued admissions after pause",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const admitted = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();

        const run = yield* seedRun({});
        fakes.process.mockImplementation(() =>
          Effect.gen(function* () {
            yield* Deferred.succeed(admitted, undefined);
            yield* Deferred.await(release);
            return { status: "succeeded" } as const;
          }),
        );
        const fiber = yield* runBackfill(run.id).pipe(Effect.forkScoped);

        yield* Deferred.await(admitted);
        const admittedRun = yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } });
        const active = yield* db.backfillRunItem.findFirstOrThrow({
          where: { runId: run.id, status: "running" },
        });

        expect(admittedRun.nextAdmissionAt?.getTime()).toBe(
          (active.startedAt?.getTime() ?? 0) + 1000,
        );
        expect(fakes.process).toHaveBeenCalledTimes(1);

        yield* controlBackfill({
          request: { runId: run.id, action: "pause" },
          actor: "operator@example.test",
        });
        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(fiber);

        expect(fakes.process).toHaveBeenCalledTimes(1);
        expect(
          yield* db.backfillRunItem.count({ where: { runId: run.id, status: "pending" } }),
        ).toBe(1);
        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "paused",
        });
      }).pipe(Effect.provide(dependencies)),
    { timeout: 120_000 },
  );

  it.scopedLive(
    "rechecks a lowered concurrency limit before admitting an already selected record",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const admitted = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();

        const run = yield* seedRun({});
        fakes.process.mockImplementation(() =>
          Effect.gen(function* () {
            yield* Deferred.succeed(admitted, undefined);
            yield* Deferred.await(release);
            return { status: "succeeded" } as const;
          }),
        );
        const fiber = yield* runBackfill(run.id).pipe(Effect.forkScoped);

        yield* Deferred.await(admitted);
        const first = yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } });
        yield* controlBackfill({
          request: {
            runId: run.id,
            action: "update_limits",
            limits: { concurrency: 1, itemsPerMinute: 60 },
          },
          actor: "operator@example.test",
        });
        const pending = yield* db.backfillRunItem.findFirstOrThrow({
          where: { runId: run.id, status: "pending" },
        });
        yield* startItem(run.id, pending.id);

        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          nextAdmissionAt: first.nextAdmissionAt,
        });

        expect(fakes.process).toHaveBeenCalledTimes(1);
        expect(
          yield* db.backfillRunItem.count({ where: { runId: run.id, status: "running" } }),
        ).toBe(1);
        expect(
          yield* db.backfillRunItem.count({ where: { runId: run.id, status: "pending" } }),
        ).toBe(1);

        yield* Deferred.succeed(release, undefined);
        yield* Fiber.join(fiber);

        expect(fakes.process).toHaveBeenCalledTimes(2);
        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "completed",
          concurrency: 1,
          activeKey: null,
        });
      }).pipe(Effect.provide(dependencies)),
    { timeout: 120_000 },
  );

  it.scopedLive(
    "retries infrastructure failures and continues after a terminal record failure",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const goodId = createId();
        const badId = createId();
        const attempts = yield* Ref.make(0);
        const run = yield* seedRun({
          items: [
            { id: goodId, status: "running" },
            { id: badId, status: "running" },
          ],
        });
        fakes.process.mockImplementation((request: ProcessBackfillOptions) =>
          Effect.gen(function* () {
            if (request.itemId === badId)
              return yield* new BackfillItemFailed({ code: "permanent_failure" });

            const attempt = yield* Ref.getAndUpdate(attempts, (count) => count + 1);

            if (attempt < 2) return yield* new BackfillQueueUnavailable();

            return { status: "succeeded" } as const;
          }),
        );

        yield* runBackfill(run.id);

        expect(
          yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: goodId } }),
        ).toMatchObject({ status: "succeeded", attempt: 3 });
        expect(yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: badId } })).toMatchObject(
          { status: "failed", attempt: 1, errorCode: "permanent_failure" },
        );
        expect(yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({
          status: "completed_with_errors",
          activeKey: null,
        });
      }).pipe(Effect.provide(dependencies)),
    { timeout: 120_000 },
  );
});
