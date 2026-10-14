import type { CopyLocation, CopyLocations, PeerCopies } from "#connect/copies/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet } from "effect";
import { uploadPlacement } from "#connect/copies/placement";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  IMAGE_TRANSFORM_JOB_OPTIONS,
  imageTransformDeduplication,
  transformDeduplicationId,
} from "#exports/transformImage";

const locationFilters = (locations: ReadonlyArray<CopyLocations>) =>
  Array.map(locations, ({ uploadLocation, locationIds }) => ({
    uploadLocation,
    locationId: { in: [...locationIds] },
  }));

export interface SyncMirrorCopiesOptions {
  readonly copies: PeerCopies;
  readonly teamId: string;
  readonly location: CopyLocation;
}

export const syncMirrorCopies = Effect.fn("connect.copies.syncMirror")(function* ({
  copies,
  teamId,
  location,
}: SyncMirrorCopiesOptions) {
  const db = yield* PrismaService;

  const owned = HashSet.toValues(copies.owned);

  yield* db.fileUpload.updateMany({
    where: { ...location, status: "Uploaded", id: { notIn: owned } },
    data: { status: "MarkedForDeletion" },
  });
  yield* db.fileUpload
    .updateMany({
      where: { id: { in: owned }, status: "Pending" },
      data: { status: "Uploaded", ...uploadPlacement({ teamId, location }) },
    })
    .pipe(Effect.when(() => owned.length > 0));
});

export const releaseCopies = Effect.fn("connect.copies.release")(function* (
  locations: ReadonlyArray<CopyLocations>,
) {
  const db = yield* PrismaService;

  yield* db.fileUpload.updateMany({
    where: { OR: locationFilters(locations), status: "Uploaded" },
    data: { status: "MarkedForDeletion" },
  });
});

const postFiles = (postId: string): CopyLocations => ({
  uploadLocation: "Post",
  locationIds: [postId],
});

const replyFiles = (commentIds: ReadonlyArray<string>): CopyLocations => ({
  uploadLocation: "Comment",
  locationIds: commentIds,
});

const followUpLocations = (followUp: MirrorFollowUp) =>
  MirrorFollowUp.$match(followUp, {
    PostCreated: ({ postId }) => [postFiles(postId)],
    PostEdited: ({ postId }) => [postFiles(postId)],
    ReplyCreated: ({ commentId }) => [replyFiles([commentId])],
    ReplyEdited: ({ commentId }) => [replyFiles([commentId])],
    PostRetracted: ({ postId, commentIds }) => [postFiles(postId), replyFiles(commentIds)],
    ReplyRetracted: ({ commentIds }) => [replyFiles(commentIds)],
    MessageCreated: ({ commentId }) => [replyFiles([commentId])],
  });

export const scheduleMirrorFileJobs = Effect.fn("connect.copies.scheduleJobs")(function* (
  followUp: MirrorFollowUp,
) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const files = yield* db.fileUpload.findMany({
    where: {
      OR: locationFilters(followUpLocations(followUp)),
      status: { in: ["Uploaded", "MarkedForDeletion"] },
    },
    select: { id: true, status: true, transformStatus: true },
  });
  const tolerate = <A, R>(effect: Effect.Effect<A, AddJobError | GetQueueError, R>) =>
    effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logWarning("Failed to schedule a connect file job", { cause }),
        GetQueueError: (cause) =>
          Effect.logWarning("Failed to schedule a connect file job", { cause }),
      }),
    );

  yield* Effect.forEach(
    files,
    ({ id, status, transformStatus }) =>
      Effect.all([
        tolerate(
          schedule("sync-asset-to-meilisearch", {
            payload: { fileUploadId: id },
            ...SEARCH_SYNC_JOB_OPTIONS,
            deduplication: searchSyncDeduplication(`asset:${id}`),
          }),
        ),
        tolerate(
          schedule("transform-image", {
            payload: { target: { _tag: "file", fileUploadId: id } },
            ...IMAGE_TRANSFORM_JOB_OPTIONS,
            deduplication: imageTransformDeduplication(
              transformDeduplicationId({ _tag: "file", fileUploadId: id }),
            ),
          }),
        ).pipe(Effect.when(() => status === "Uploaded" && transformStatus === "Pending")),
      ]),
    { discard: true },
  );
});
