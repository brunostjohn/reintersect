import { createHash } from "node:crypto";
import { FileSystem } from "@effect/platform";
import {
  REINTERSECT_APP_ICON_MAX_BYTES,
  ReintersectAppIconInvalidError,
  reintersectAppIconContentTypeOf,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { appCodeIconKey } from "./codeIconKey";
import { loadDeveloperApp } from "./manifestSync";

interface UploadAppCodeIconOptions {
  readonly appId: string;
  readonly iconPath: string;
}

const iconInvalid = (reason: ReintersectAppIconInvalidError["reason"], message: string) =>
  new ReintersectAppIconInvalidError({ ...reintersectApiErrorFields(message, ["icon"]), reason });

const storageUnavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("Icon storage is temporarily unavailable."),
  );

export const uploadAppCodeIcon = Effect.fn("apps.uploadCodeIcon")(function* ({
  appId,
  iconPath,
}: UploadAppCodeIconOptions) {
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;

  const { app } = yield* loadDeveloperApp(appId);
  const bytes = yield* fs
    .readFile(iconPath)
    .pipe(Effect.mapError(() => internalError("The icon could not be read.")));

  if (bytes.byteLength === 0) return yield* iconInvalid("empty", "The icon file is empty.");

  if (bytes.byteLength > REINTERSECT_APP_ICON_MAX_BYTES) {
    return yield* iconInvalid("too-large", "The icon is larger than 1 MB.");
  }

  const contentType = yield* Option.match(reintersectAppIconContentTypeOf(bytes), {
    onNone: () =>
      Effect.fail(
        iconInvalid("unsupported-type", "Use a PNG, JPEG, GIF, WebP or AVIF image for the icon."),
      ),
    onSome: Effect.succeed,
  });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const key = appCodeIconKey({ appId: app.id, sha256, contentType });

  yield* s3
    .uploadFile({ key, file: bytes, contentType })
    .pipe(
      Effect.catchTag("S3Error", (cause) =>
        Effect.logError("Failed to store the app icon", { appId, cause }).pipe(
          Effect.andThen(Effect.fail(storageUnavailable())),
        ),
      ),
    );
  yield* Effect.annotateCurrentSpan({ "app.id": app.id, "app.icon.bytes": bytes.byteLength });

  return { assetId: key };
});
