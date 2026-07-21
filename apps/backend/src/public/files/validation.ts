import { FileSystem } from "@effect/platform";
import { type ReintersectMimeType, ReintersectMimeTypes } from "@reintersect/api";
import {
  ReintersectApiEmptyAssetError,
  ReintersectApiInvalidAssetMimeTypeError,
  ReintersectApiInvalidAssetNameError,
} from "@reintersect/api/errors";
import { Effect, HashSet } from "effect";
import { internalError, reintersectApiErrorFields } from "@/public/errors";

const mimeTypes = HashSet.fromIterable<string>(ReintersectMimeTypes);
const MAX_NAME_LENGTH = 255;

export const validateFileName = Effect.fn("reintersectApi.files.validateName")(function* (
  rawName: string,
) {
  const name = rawName.trim();

  return yield* Effect.if(name.length > 0 && name.length <= MAX_NAME_LENGTH, {
    onTrue: () => Effect.succeed(name),
    onFalse: () =>
      Effect.fail(
        new ReintersectApiInvalidAssetNameError({
          ...reintersectApiErrorFields("The asset name is invalid.", ["payload", "name"]),
          name,
        }),
      ),
  });
});

export const validateFileMimeType = Effect.fn("reintersectApi.files.validateMimeType")(function* (
  declared: ReintersectMimeType,
  source: string,
) {
  const matchesSource = source.length === 0 || source === declared;

  return yield* Effect.if(HashSet.has(mimeTypes, declared) && matchesSource, {
    onTrue: () => Effect.succeed(declared),
    onFalse: () =>
      Effect.fail(
        new ReintersectApiInvalidAssetMimeTypeError({
          ...reintersectApiErrorFields("The asset MIME type is invalid.", ["payload", "mimeType"]),
          mimeType: declared,
        }),
      ),
  });
});

export const inspectFileSize = Effect.fn("reintersectApi.files.inspectSize")(function* (
  path: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const info = yield* fileSystem.stat(path).pipe(
    Effect.catchTags({
      BadArgument: () => Effect.fail(internalError("Failed to inspect the uploaded file.")),
      SystemError: () => Effect.fail(internalError("Failed to inspect the uploaded file.")),
    }),
  );
  const size = Number(info.size);

  yield* Effect.if(Number.isSafeInteger(size) && size >= 0, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(internalError("The uploaded file size is not supported.")),
  });
  yield* Effect.if(size > 0, {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiEmptyAssetError(
          reintersectApiErrorFields("The uploaded file is empty.", ["payload", "file"]),
        ),
      ),
  });

  return size;
});
