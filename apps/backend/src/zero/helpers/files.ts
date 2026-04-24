import type { UploadLocation } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { getMatchingNodes } from "@reintersect/ui/extensions";
import { Array, Effect, Match, pipe } from "effect";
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
    uploadIds,
    Array.map((id) => tx.mutate.fileUpload.update({ id, uploadLocation: location, locationId })),
    Effect.all,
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

  yield* pipe(
    filesToMark,
    Array.map((file) => tx.mutate.fileUpload.update({ id: file.id, status: "MarkedForDeletion" })),
    Effect.all,
  );

  yield* Effect.annotateCurrentSpan({ count: filesToMark.length });
});
