import type { UploadLocation } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { defer } from "@reintersect/effect/utils";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import { Array, Effect, HashSet, pipe } from "effect";
import { scheduleAssetSync } from "#meilisearchSync";
import {
  copyUpload,
  existingUploadCopies,
  updateCopiedUploadContent,
  uploadPlacement,
} from "#zero/helpers/copiedUploads";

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

  const placement = yield* uploadPlacement(location, locationId);
  const copies = yield* Effect.forEach(
    uploads,
    Effect.fn(function* (upload) {
      if (upload.status !== "Uploaded") {
        return yield* new BadRequestError({ message: "Upload has not completed successfully" });
      }

      if (upload.uploadLocation !== null || upload.locationId !== null) {
        const id = yield* copyUpload({
          memberId,
          sourceId: upload.id,
          location,
          locationId,
          placement,
        });
        return [upload.id, id] as const;
      }

      if (upload.memberId !== memberId) {
        return yield* new NotAllowedError({ message: "Upload does not belong to this member" });
      }

      yield* tx.mutate.fileUpload.update({
        id: upload.id,
        uploadLocation: location,
        locationId,
        ...placement,
      });
      yield* defer(scheduleAssetSync(upload.id)).pipe(
        Effect.when(() => location === "Post" || location === "Comment"),
      );
      return [upload.id, upload.id] as const;
    }),
  );

  return new Map(copies.filter(([source, target]) => source !== target));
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
  const copies = yield* validateAndAssociateUploadIds(
    memberId,
    location,
    locationId,
    getUploadAssetIds(content),
  );
  if (copies) yield* updateCopiedUploadContent({ location, locationId, copies });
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
  const currentUploads = yield* queryUploadedFiles(location, locationId);
  const existingCopies = existingUploadCopies(currentUploads, content);
  const referencedIds = HashSet.fromIterable(
    getUploadAssetIds(content).map((id) => existingCopies.get(id) ?? id),
  );
  if (HashSet.size(referencedIds) === 0) return;
  const currentIds = pipe(
    currentUploads,
    Array.map(({ id }) => id),
    HashSet.fromIterable,
  );
  const addedIds = pipe(referencedIds, HashSet.difference(currentIds), HashSet.toValues);

  const copies = yield* validateAndAssociateUploadIds(memberId, location, locationId, addedIds);
  yield* updateCopiedUploadContent({
    location,
    locationId,
    copies: new Map([...existingCopies, ...(copies ?? [])]),
  });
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

  const draftUploads = yield* queryUploadedFiles("PostDraft", draftId);
  const existingCopies = existingUploadCopies(draftUploads, content);
  const referencedIds = pipe(
    getUploadAssetIds(content).map((id) => existingCopies.get(id) ?? id),
    HashSet.fromIterable,
    HashSet.toValues,
  );
  if (referencedIds.length === 0) return;

  yield* Effect.annotateCurrentSpan({ uploads: referencedIds });

  const uploads = yield* tx.run(builder.fileUpload.where("id", "IN", referencedIds));

  if (uploads.length !== referencedIds.length) {
    return yield* new BadRequestError({ message: "File uploads not found" });
  }

  const transferable = uploads.filter(
    (upload) =>
      upload.memberId === memberId &&
      ((upload.uploadLocation === null && upload.locationId === null) ||
        (upload.uploadLocation === "PostDraft" && upload.locationId === draftId)),
  );
  const copiedIds = uploads.filter((upload) => !transferable.includes(upload)).map(({ id }) => id);
  const copies = yield* validateAndAssociateUploadIds(memberId, "Post", postId, copiedIds);
  yield* updateCopiedUploadContent({
    location: "Post",
    locationId: postId,
    copies: new Map([...existingCopies, ...(copies ?? [])]),
  });

  yield* Effect.forEach(transferable, (upload) =>
    Effect.fail(new BadRequestError({ message: "Upload has not completed successfully" })).pipe(
      Effect.unless(() => upload.status === "Uploaded"),
    ),
  );

  const placement = yield* uploadPlacement("Post", postId);

  yield* pipe(
    transferable.map(({ id }) => id),
    Array.map((id) =>
      tx.mutate.fileUpload.update({ id, uploadLocation: "Post", locationId: postId, ...placement }),
    ),
    Effect.all,
  );

  yield* defer(...Array.map(transferable, ({ id }) => scheduleAssetSync(id)));
});

export const reassociateUploads = Effect.fn("utils.reassociateUploads")(function* (
  memberId: string,
  location: UploadLocation,
  locationId: string,
  content: JSONContent,
) {
  if (!content) return;

  const currentUploads = yield* queryUploadedFiles(location, locationId);
  const existingCopies = existingUploadCopies(currentUploads, content);
  const newUploadIds = new Set(
    getUploadAssetIds(content).map((id) => existingCopies.get(id) ?? id),
  );
  const currentIds = new Set(currentUploads.map((u) => u.id));

  const removedUploads = currentUploads.filter((u) => !newUploadIds.has(u.id));
  const addedIds = [...newUploadIds].filter((id) => !currentIds.has(id));

  yield* markFilesForDeletion(removedUploads);
  const copies = yield* validateAndAssociateUploadIds(memberId, location, locationId, addedIds);
  yield* updateCopiedUploadContent({
    location,
    locationId,
    copies: new Map([...existingCopies, ...(copies ?? [])]),
  });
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
