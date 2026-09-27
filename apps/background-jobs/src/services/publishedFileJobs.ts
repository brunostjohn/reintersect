import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { Effect, Option } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoScheduling } from "#videos/scheduling";

interface PublishedFile {
  readonly id: string;
  readonly mimeType: string;
}

interface PreparedPublishedFile {
  readonly mimeType: string;
  readonly byteSize: number;
}

const PUBLISHED_DOCUMENT_MIME_TYPES = ["application/json", "application/pdf"];

const publishedMediaCategory = (mimeType: string) => {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("text/") || PUBLISHED_DOCUMENT_MIME_TYPES.includes(mimeType)) {
    return "document";
  }
  return "other";
};

export const schedulePublishedFileJobs = Effect.fn("codingWorkspace.schedulePublishedFileJobs")(
  function* (uploaded: ReadonlyArray<PublishedFile>) {
    const searchSync = yield* Effect.serviceOption(SearchSyncScheduler);
    const imageTransforms = yield* Effect.serviceOption(ImageTransformScheduler);
    const videoScheduling = yield* Effect.serviceOption(VideoScheduling);

    yield* Option.match(searchSync, {
      onNone: () => Effect.void,
      onSome: (scheduler) =>
        Effect.forEach(
          uploaded,
          ({ id }) =>
            scheduler.scheduleAssetSync(id).pipe(
              Effect.catchAll((cause) =>
                Effect.logWarning("Could not schedule the published file search sync", {
                  cause,
                  fileUploadId: id,
                }),
              ),
            ),
          { discard: true },
        ),
    });

    yield* Option.match(imageTransforms, {
      onNone: () => Effect.void,
      onSome: (scheduler) =>
        Effect.forEach(
          uploaded.filter(({ mimeType }) => isRasterImageMimeType(mimeType)),
          ({ id }) =>
            scheduler.scheduleTransform({ _tag: "file", fileUploadId: id }).pipe(
              Effect.catchAll((cause) =>
                Effect.logWarning("Could not schedule the published image transform", {
                  cause,
                  fileUploadId: id,
                }),
              ),
            ),
          { discard: true },
        ),
    });

    yield* Option.match(videoScheduling, {
      onNone: () => Effect.void,
      onSome: (scheduler) =>
        Effect.forEach(
          uploaded.filter(({ mimeType }) => mimeType.startsWith("video/")),
          ({ id }) =>
            scheduler.scheduleIngest(id).pipe(
              Effect.catchAll((cause) =>
                Effect.logWarning("Could not schedule the published video ingest", {
                  cause,
                  fileUploadId: id,
                }),
              ),
            ),
          { discard: true },
        ),
    });
  },
);

export const publishedFilesAnalytics = (prepared: ReadonlyArray<PreparedPublishedFile>) => {
  const categories = prepared.map((file) => publishedMediaCategory(file.mimeType));
  const countOf = (category: ReturnType<typeof publishedMediaCategory>) =>
    categories.filter((value) => value === category).length;

  return {
    attachment_count: prepared.length,
    total_bytes: prepared.reduce((total, file) => total + file.byteSize, 0),
    image_count: countOf("image"),
    document_count: countOf("document"),
    audio_count: countOf("audio"),
    video_count: countOf("video"),
    other_count: countOf("other"),
  };
};
