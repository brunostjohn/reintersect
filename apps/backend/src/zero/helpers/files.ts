import type { UploadLocation } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { defer } from "@reintersect/effect/utils";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import { Array, Effect, HashSet, Match, pipe } from "effect";
import { scheduleAssetSync } from "#meilisearchSync";

const extractUploadIds = (content: JSONContent) =>
  getMatchingNodes(content, ["file", "image"])
    .map((node) => node.attrs?.id)
    .filter(Boolean) as string[];

const validateAndAssociateUploadIds = Effect.fn("utils.validateAndAssociateUploadIds")(function* (
  memberId: string,
  location: UploadLocation,
  locationId: string,
  uploadIds: string[],
) {
  const uniqueUploadIds = [...new Set(uploadIds)];
  if (uniqueUploadIds.length === 0) return;

  const tx = yield* TransactionService;

  yield* Effect.annotateCurrentSpan({ uploads: uniqueUploadIds });

  const uploads = yield* tx.run(builder.fileUpload.where("id", "IN", uniqueUploadIds));

  if (uploads.length !== uniqueUploadIds.length) {
    const foundIds = new Set(uploads.map((u) => u.id));
    const missing = uniqueUploadIds.filter((id) => !foundIds.has(id));
    yield* Effect.annotateCurrentSpan({ missingUploadIds: missing });

    return yield* new BadRequestError({ message: "File uploads not found" });
  }

  yield* pipe(
    uploads,
    Array.map((upload) =>
      Match.value(upload).pipe(
        Match.when(
          ({ memberId: mid }) => mid !== memberId,
          () =>
            Effect.fail(new NotAllowedError({ message: "Upload does not belong to this member" })),
        ),
        Match.when(
          ({ uploadLocation, locationId: lid }) => uploadLocation !== null || lid !== null,
          () =>
            Effect.fail(
              new NotAllowedError({
                message: "Upload is already associated with another location",
              }),
            ),
        ),
        Match.when(
          ({ status }) => status !== "Uploaded",
          () =>
            Effect.fail(new BadRequestError({ message: "Upload has not completed successfully" })),
        ),
        Match.orElse(() => Effect.void),
      ),
    ),
    Effect.all,
  );

  yield* pipe(
    uniqueUploadIds,
    Array.map((id) => tx.mutate.fileUpload.update({ id, uploadLocation: location, locationId })),
    Effect.all,
  );

  yield* defer(...Array.map(uniqueUploadIds, scheduleAssetSync)).pipe(
    Effect.when(() => location === "Post" || location === "Comment"),
  );
});

const queryUploadedFiles = Effect.fn("utils.queryUploadedFiles")(function* (
  location: UploadLocation,
  locationId: string | string[],
) {
  const ids = Array.ensure(locationId);
  if (ids.length === 0) return [];
  const tx = yield* TransactionService;
  return yield* tx.run(
    builder.fileUpload
      .where("uploadLocation", "=", location)
      .where("locationId", "IN", ids)
      .where("status", "=", "Uploaded"),
  );
});

interface FileUpload {
  id: string;
}

const markFilesForDeletion = Effect.fn("utils.markFilesForDeletion")(function* (
  files: FileUpload[],
) {
  if (files.length === 0) return;
  const tx = yield* TransactionService;
  yield* pipe(
    files,
    Array.map((file) => tx.mutate.fileUpload.update({ id: file.id, status: "MarkedForDeletion" })),
    Effect.all,
  );
  yield* Effect.annotateCurrentSpan({ markedForDeletion: files.length });
  yield* defer(...Array.map(files, ({ id }) => scheduleAssetSync(id)));
});

export const associateUploads = Effect.fn("utils.associateUploads")(function* (
  memberId: string,
  location: UploadLocation,
  locationId: string,
  content: JSONContent,
) {
  if (!content) return;
  yield* validateAndAssociateUploadIds(memberId, location, locationId, extractUploadIds(content));
});

interface AssociateAddedUploadsOptions {
  memberId: string;
  location: UploadLocation;
  locationId: string;
  content: JSONContent;
}

export const associateAddedUploads = Effect.fn("utils.associateAddedUploads")(function* ({
  memberId,
  location,
  locationId,
  content,
}: AssociateAddedUploadsOptions) {
  const referencedIds = HashSet.fromIterable(extractUploadIds(content));
  if (HashSet.size(referencedIds) === 0) return;

  const currentUploads = yield* queryUploadedFiles(location, locationId);
  const currentIds = pipe(
    currentUploads,
    Array.map(({ id }) => id),
    HashSet.fromIterable,
  );
  const addedIds = pipe(referencedIds, HashSet.difference(currentIds), HashSet.toValues);

  yield* validateAndAssociateUploadIds(memberId, location, locationId, addedIds);
});

interface PublishDraftUploadsOptions {
  memberId: string;
  draftId: string;
  postId: string;
  content: JSONContent;
}

const transferReferencedDraftUploadsToPost = Effect.fn(
  "utils.transferReferencedDraftUploadsToPost",
)(function* ({ memberId, draftId, postId, content }: PublishDraftUploadsOptions) {
  const tx = yield* TransactionService;

  const referencedIds = pipe(extractUploadIds(content), HashSet.fromIterable, HashSet.toValues);
  if (referencedIds.length === 0) return;

  yield* Effect.annotateCurrentSpan({ uploads: referencedIds });

  const uploads = yield* tx.run(builder.fileUpload.where("id", "IN", referencedIds));

  if (uploads.length !== referencedIds.length) {
    return yield* new BadRequestError({ message: "File uploads not found" });
  }

  yield* pipe(
    uploads,
    Array.map((upload) =>
      Match.value(upload).pipe(
        Match.when(
          ({ memberId: mid }) => mid !== memberId,
          () =>
            Effect.fail(new NotAllowedError({ message: "Upload does not belong to this member" })),
        ),
        Match.when(
          ({ uploadLocation, locationId }) =>
            !(
              (uploadLocation === null && locationId === null) ||
              (uploadLocation === "PostDraft" && locationId === draftId)
            ),
          () =>
            Effect.fail(
              new NotAllowedError({
                message: "Upload is already associated with another location",
              }),
            ),
        ),
        Match.when(
          ({ status }) => status !== "Uploaded",
          () =>
            Effect.fail(new BadRequestError({ message: "Upload has not completed successfully" })),
        ),
        Match.orElse(() => Effect.void),
      ),
    ),
    Effect.all,
  );

  yield* pipe(
    referencedIds,
    Array.map((id) =>
      tx.mutate.fileUpload.update({ id, uploadLocation: "Post", locationId: postId }),
    ),
    Effect.all,
  );

  yield* defer(...Array.map(referencedIds, scheduleAssetSync));
});

export const reassociateUploads = Effect.fn("utils.reassociateUploads")(function* (
  memberId: string,
  location: UploadLocation,
  locationId: string,
  content: JSONContent,
) {
  if (!content) return;

  const newUploadIds = new Set(extractUploadIds(content));
  const currentUploads = yield* queryUploadedFiles(location, locationId);
  const currentIds = new Set(currentUploads.map((u) => u.id));

  const removedUploads = currentUploads.filter((u) => !newUploadIds.has(u.id));
  const addedIds = [...newUploadIds].filter((id) => !currentIds.has(id));

  if (removedUploads.length === 0 && addedIds.length === 0) return;

  yield* markFilesForDeletion(removedUploads);
  yield* validateAndAssociateUploadIds(memberId, location, locationId, addedIds);
});

export const deleteAssociatedUploads = Effect.fn("utils.deleteAssociatedUploads")(function* (
  location: UploadLocation,
  locationId: string | string[],
) {
  yield* Effect.log(location, locationId, "Deleting associated uploads");
  const uploads = yield* queryUploadedFiles(location, locationId);
  yield* markFilesForDeletion(uploads);
});

export const publishDraftUploads = Effect.fn("utils.publishDraftUploads")(function* (
  options: PublishDraftUploadsOptions,
) {
  yield* transferReferencedDraftUploadsToPost(options);
  yield* deleteAssociatedUploads("PostDraft", options.draftId);
});
