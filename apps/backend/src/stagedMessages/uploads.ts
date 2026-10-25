import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect } from "effect";

interface PublishedUploadsOptions {
  readonly ctx: SessionCtx;
  readonly content: JSONContent;
}

export const requireFinishedOwnUploads = Effect.fn("stagedMessages.requireFinishedOwnUploads")(
  function* ({ ctx, content }: PublishedUploadsOptions) {
    const tx = yield* TransactionService;

    const ids = Array.dedupe(getUploadAssetIds(content));

    if (!Array.isNonEmptyReadonlyArray(ids)) return;

    const uploads = yield* tx.run(
      builder.fileUpload
        .where("id", "IN", [...ids])
        .where("memberId", "=", ctx.memberId)
        .where("status", "=", "Uploaded"),
    );

    yield* Effect.annotateCurrentSpan({
      "staged.upload_count": ids.length,
      "staged.finished_upload_count": uploads.length,
    });

    if (uploads.length !== ids.length) {
      return yield* new InvalidArgumentException({
        argumentName: "content",
        message: "Every attachment must be one of your uploads that has finished",
      });
    }
  },
);
