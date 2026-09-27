import type { RedisClientService } from "@reintersect/effect/services";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Ref, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import {
  RetryFailedVideoIngestsPayload,
  RetryFailedVideoIngestsRpc,
} from "./retryFailedVideoIngests";

interface RetryResult {
  readonly dryRun: boolean;
  readonly total: number;
  readonly scheduled: number;
  readonly byOrganization: ReadonlyArray<{
    readonly organizationId: string;
    readonly count: number;
  }>;
}

type RegisteredRun = (
  payload: object,
  context: RetoolContext,
) => Effect.Effect<RetryResult, unknown, PrismaService | RedisClientService>;

interface VideoRow {
  readonly fileUploadId: string;
  readonly orgId: string;
  readonly status: string;
  readonly muxAssetId: string | null;
}

interface FindManyArgs {
  readonly where: Readonly<Record<string, unknown>>;
}

const VIDEO_ROWS: ReadonlyArray<VideoRow> = [
  { fileUploadId: "fileuploadc", orgId: "org_2", status: "Errored", muxAssetId: null },
  { fileUploadId: "fileuploada", orgId: "org_1", status: "Errored", muxAssetId: null },
  { fileUploadId: "fileuploadb", orgId: "org_1", status: "Errored", muxAssetId: null },
  { fileUploadId: "fileuploadd", orgId: "org_1", status: "Errored", muxAssetId: "asset-9" },
  { fileUploadId: "fileuploade", orgId: "org_2", status: "Ready", muxAssetId: null },
];

const PrismaFakeLayer = Layer.succeed(PrismaService, {
  videoAsset: {
    findMany: ({ where }: FindManyArgs) =>
      Effect.sync(() =>
        VIDEO_ROWS.filter((row) =>
          Object.entries(where).every(([key, value]) => row[key as keyof VideoRow] === value),
        )
          .map(({ fileUploadId, orgId }) => ({ fileUploadId, orgId }))
          .sort((left, right) => left.fileUploadId.localeCompare(right.fileUploadId)),
      ),
  },
} as never);

const TestLayer = Layer.mergeAll(
  PrismaFakeLayer,
  Layer.provideMerge(BackgroundJobs.DefaultWithoutDependencies, RedisTestLayer),
);

const registeredRun = Effect.gen(function* () {
  const runs = yield* Ref.make<ReadonlyArray<RegisteredRun>>([]);
  const retool = {
    register: ({ run }: { readonly run: RegisteredRun }) =>
      Ref.update(runs, (current) => [...current, run]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    RetryFailedVideoIngestsRpc.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  const registered = yield* Array.head(yield* Ref.get(runs));

  return (args: object) =>
    Schema.decodeUnknown(RetryFailedVideoIngestsPayload)(args).pipe(
      Effect.flatMap((payload) => registered(payload, {} as RetoolContext)),
    );
});

const queuedIngests = Effect.gen(function* () {
  const backgroundJobs = yield* BackgroundJobs;
  const queue = yield* backgroundJobs.getQueue("ingest-video-to-mux");
  const jobs = yield* Effect.promise(() => queue.getJobs(["wait", "delayed"]));

  return jobs.map((job) => job.data.payload.fileUploadId).sort();
});

const EXPECTED_BY_ORGANIZATION = [
  { organizationId: "org_1", count: 2 },
  { organizationId: "org_2", count: 1 },
];

describe("RetryFailedVideoIngests", () => {
  it.scoped("counts ingests that never created a Mux asset without scheduling by default", () =>
    Effect.gen(function* () {
      const run = yield* registeredRun;

      expect(yield* run({})).toEqual({
        dryRun: true,
        total: 3,
        scheduled: 0,
        byOrganization: EXPECTED_BY_ORGANIZATION,
      });
      expect(yield* queuedIngests).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scoped("schedules one ingest per failed row when dryRun is false", () =>
    Effect.gen(function* () {
      const run = yield* registeredRun;

      expect(yield* run({ dryRun: false })).toEqual({
        dryRun: false,
        total: 3,
        scheduled: 3,
        byOrganization: EXPECTED_BY_ORGANIZATION,
      });
      expect(yield* queuedIngests).toEqual(["fileuploada", "fileuploadb", "fileuploadc"]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
