import type { UploadLocation } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { getMatchingNodes } from "@reintersect/ui/extensions";
import { Effect } from "effect";
import { builder } from "@/zero/builder";

export const associateUploads = Effect.fn("utils.associateUploads")(function* (
  memberId: string,
  location: UploadLocation,
  locationId: string,
  content: JSONContent,
) {
  if (!content) return;

  const tx = yield* TransactionService;
  const uploadNodes = getMatchingNodes(content, ["file", "image"]);
  const uploadIds = uploadNodes.map((node) => node.attrs?.id).filter(Boolean);

  yield* Effect.annotateCurrentSpan({ uploads: uploadIds });

  if (uploadIds.length === 0) return;

  const uploads = yield* tx.run(builder.fileUpload.where("id", "IN", uploadIds));

  if (uploads.length !== uploadIds.length) {
    const foundIds = new Set(uploads.map((u) => u.id));
    const missing = uploadIds.filter((id) => !foundIds.has(id));
    yield* Effect.annotateCurrentSpan({ missingUploadIds: missing });

    return yield* Effect.fail(new BadRequestError({ message: "File uploads not found" }));
  }

  yield* Effect.all(
    uploads.map((upload) =>
      Effect.gen(function* () {
        if (upload.memberId !== memberId) {
          return yield* Effect.fail(
            new NotAllowedError({ message: "Upload does not belong to this member" }),
          );
        }
        if (upload.uploadLocation !== null || upload.locationId !== null) {
          return yield* Effect.fail(
            new NotAllowedError({ message: "Upload is already associated with another location" }),
          );
        }
        if (upload.status !== "Uploaded") {
          return yield* Effect.fail(
            new BadRequestError({ message: "Upload has not completed successfully" }),
          );
        }
      }),
    ),
  );

  yield* Effect.all(
    uploadIds.map((id) =>
      tx.mutate.fileUpload.update({
        id,
        uploadLocation: location,
        locationId,
      }),
    ),
  );
});

export const deleteAssociatedUploads = Effect.fn("utils.deleteAssociatedUploads")(function* (
  location: UploadLocation,
  locationId: string | string[],
) {
  const ids = Array.isArray(locationId) ? locationId : [locationId];
  if (ids.length === 0) return;

  const tx = yield* TransactionService;
  yield* Effect.annotateCurrentSpan({ location, locationIds: ids });

  yield* Effect.log(location, ids, "Deleting associated uploads");

  const filesToMark = yield* tx.run(
    builder.fileUpload
      .where("uploadLocation", "=", location)
      .where("locationId", "IN", ids)
      .where("status", "=", "Uploaded"),
  );

  if (filesToMark.length === 0) {
    yield* Effect.annotateCurrentSpan({ count: 0 });
    return;
  }

  yield* Effect.all(
    filesToMark.map((file) =>
      tx.mutate.fileUpload.update({
        id: file.id,
        status: "MarkedForDeletion",
      }),
    ),
  );

  yield* Effect.annotateCurrentSpan({ count: filesToMark.length });
});
