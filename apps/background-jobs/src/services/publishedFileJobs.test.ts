import type { TransformTarget } from "#exports/transformImage";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { AddJobError } from "#exports/errors/index";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SearchSyncScheduler, type SearchSyncSchedulerService } from "#services/searchSync";
import { VideoScheduling } from "#videos/scheduling";
import { publishedFilesAnalytics, schedulePublishedFileJobs } from "./publishedFileJobs";

const queueFailure = (jobId: string) =>
  Effect.fail(new AddJobError({ jobId, originalError: Option.none() }));

const schedulers = ({ failIngest = false } = {}) => {
  const ingested: Array<string> = [];
  const synced: Array<string> = [];
  const transformed: Array<TransformTarget> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(SearchSyncScheduler, {
      scheduleAssetSync: (fileUploadId: string) =>
        Effect.sync(() => {
          synced.push(fileUploadId);
        }),
    } as unknown as SearchSyncSchedulerService),
    Layer.succeed(ImageTransformScheduler, {
      scheduleTransform: (target) =>
        Effect.sync(() => {
          transformed.push(target);
        }),
    }),
    Layer.succeed(VideoScheduling, {
      scheduleIngest: (fileUploadId) =>
        failIngest
          ? queueFailure(fileUploadId)
          : Effect.sync(() => {
              ingested.push(fileUploadId);
            }),
      scheduleTranscriptFetch: () => Effect.void,
    }),
  );
  return { ingested, layer, synced, transformed };
};

const UPLOADED = [
  { id: "clip", mimeType: "video/mp4" },
  { id: "shot", mimeType: "image/png" },
  { id: "memo", mimeType: "audio/mp4" },
];

describe("schedulePublishedFileJobs", () => {
  it.effect("schedules one ingest per video and search sync for every file", () => {
    const test = schedulers();
    return Effect.gen(function* () {
      yield* schedulePublishedFileJobs(UPLOADED);

      expect(test.ingested).toStrictEqual(["clip"]);
      expect(test.synced).toStrictEqual(["clip", "shot", "memo"]);
      expect(test.transformed).toStrictEqual([{ _tag: "file", fileUploadId: "shot" }]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps scheduling the other jobs when a queue rejects the ingest", () => {
    const test = schedulers({ failIngest: true });
    return Effect.gen(function* () {
      yield* schedulePublishedFileJobs(UPLOADED);

      expect(test.ingested).toStrictEqual([]);
      expect(test.synced).toStrictEqual(["clip", "shot", "memo"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("schedules nothing when no scheduler is available", () =>
    schedulePublishedFileJobs(UPLOADED),
  );
});

describe("publishedFilesAnalytics", () => {
  it("places every published file in exactly one media bucket", () => {
    expect(
      publishedFilesAnalytics([
        { mimeType: "video/mp4", byteSize: 10 },
        { mimeType: "audio/mp4", byteSize: 5 },
        { mimeType: "image/png", byteSize: 3 },
        { mimeType: "application/pdf", byteSize: 2 },
        { mimeType: "text/csv", byteSize: 1 },
        { mimeType: "application/octet-stream", byteSize: 1 },
      ]),
    ).toStrictEqual({
      attachment_count: 6,
      total_bytes: 22,
      image_count: 1,
      document_count: 2,
      audio_count: 1,
      video_count: 1,
      other_count: 1,
    });
  });
});
