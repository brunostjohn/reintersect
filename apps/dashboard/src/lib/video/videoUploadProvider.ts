import type {
  VideoUploadCompleteFailure,
  VideoUploadCreateFailure,
  VideoUploadProvider,
} from "@reintersect/tiptap-svelte";
import { Effect, Either } from "effect";
import { analytics } from "$lib/analytics";
import { APIClient } from "$lib/effect/api";

interface VideoUploadRuntime {
  runPromise: <A, E>(
    effect: Effect.Effect<A, E, APIClient>,
    options?: { readonly signal?: AbortSignal },
  ) => Promise<A>;
}

interface VideoUploadProviderOptions {
  runtime: VideoUploadRuntime;
}

export const makeVideoUploadProvider = ({
  runtime,
}: VideoUploadProviderOptions): VideoUploadProvider => ({
  create: ({ fileName, mimeType, fileSize }, signal) =>
    runtime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.VideoUploads.createVideoUpload({ payload: { fileName, mimeType, fileSize } }),
      ).pipe(
        Effect.map((target) => Either.right(target)),
        Effect.catchTags({
          VideoUploadRejectedError: () =>
            Effect.succeed(Either.left<VideoUploadCreateFailure>("rejected")),
        }),
        Effect.orElseSucceed(() => Either.left<VideoUploadCreateFailure>("network")),
      ),
      { signal },
    ),
  complete: (fileUploadId, signal) =>
    runtime.runPromise(
      Effect.flatMap(APIClient, (client) =>
        client.VideoUploads.completeVideoUpload({ path: { fileUploadId } }),
      ).pipe(
        Effect.map(({ status }) => Either.right({ status })),
        Effect.catchTags({
          VideoUploadNotReceivedError: () =>
            Effect.succeed(Either.left<VideoUploadCompleteFailure>("not_received")),
          VideoUploadFailedError: () =>
            Effect.succeed(Either.left<VideoUploadCompleteFailure>("failed")),
        }),
        Effect.orElseSucceed(() => Either.left<VideoUploadCompleteFailure>("network")),
      ),
      { signal },
    ),
  onFailed: ({ failureCategory, retryable, sizeBucket, surface }) =>
    analytics.capture("video_upload_failed", {
      editor_surface: surface,
      failure_category: failureCategory,
      retryable,
      size_bucket: sizeBucket,
    }),
});
