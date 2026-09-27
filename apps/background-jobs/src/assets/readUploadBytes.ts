import type { FileUpload } from "@reintersect/database";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Match } from "effect";

export const readUploadBytes = Effect.fn("assets.readUploadBytes")(function* (
  file: Pick<FileUpload, "bucket" | "objectUrl">,
) {
  const s3 = yield* S3Service;

  return yield* Match.value(file.bucket).pipe(
    Match.when("aphrodite", () => s3.readFile({ bucket: "aphrodite", key: file.objectUrl })),
    Match.when("apollo", () => s3.readFile({ bucket: "apollo", key: file.objectUrl })),
    Match.when(s3.agentAttachmentsBucket, () => s3.readAgentAttachment(file.objectUrl)),
    Match.when("seed-fixtures", () =>
      Effect.fail(
        new S3Error({
          cause: new MissingObjectCause({ message: "Seed fixtures have no stored object" }),
        }),
      ),
    ),
    Match.when("mux", () =>
      Effect.fail(
        new S3Error({
          cause: new MissingObjectCause({ message: "Mux-hosted uploads have no stored object" }),
        }),
      ),
    ),
    Match.orElse((bucket) => Effect.dieMessage(`Unknown upload bucket ${bucket}`)),
  );
});
