import type { SetAppIconPayload } from "./iconSchemas";
import { PrismaService } from "@reintersect/database";
import { S3Service, uploadProfileImageBytes } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { scheduleImageTransform } from "#imageTransforms";
import { dbFailure, loadManagedApp } from "./access";
import { isAppCodeIconKey } from "./codeIconKey";
import { AppIconRejectedError, AppIconSetInCodeError, AppIconUploadFailedError } from "./errors";

const APP_ICON_BUCKET = "apollo";

const appIconPrefix = (appId: string) => `appIcons/${appId}`;

export const setAppIcon = Effect.fn("apps.setIcon")(function* ({
  appId,
  icon,
}: typeof SetAppIconPayload.Type) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  yield* loadManagedApp({ appId });

  const current = yield* db.app
    .findUnique({ where: { id: appId }, select: { iconAssetId: true, iconSetInCode: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the app icon")));

  if (current?.iconSetInCode === true) return yield* new AppIconSetInCodeError({ appId });

  const previous = Option.fromNullable(current?.iconAssetId);
  const iconAssetId = yield* Option.match(Option.fromNullable(icon), {
    onNone: () => Effect.succeed(null),
    onSome: ({ bytes, contentType }) =>
      uploadProfileImageBytes({ bytes, contentType, prefix: appIconPrefix(appId) }).pipe(
        Effect.catchTags({
          BadRequestError: () => Effect.fail(new AppIconRejectedError()),
          S3Error: (cause) =>
            Effect.logError("Failed to upload the app icon", { appId, cause }).pipe(
              Effect.andThen(Effect.fail(new AppIconUploadFailedError())),
            ),
        }),
      ),
  });
  const saved = yield* db.app
    .updateMany({
      where: { id: appId, iconSetInCode: false },
      data: { iconAssetId, iconTransformedAt: null },
    })
    .pipe(Effect.mapError(dbFailure("Failed to save the app icon")));

  if (saved.count === 0) return yield* new AppIconSetInCodeError({ appId });

  yield* Option.match(Option.fromNullable(iconAssetId), {
    onNone: () => Effect.void,
    onSome: (key) =>
      scheduleImageTransform(
        { _tag: "app", id: appId, previousImageKey: Option.getOrUndefined(previous) },
        key,
      ),
  });

  yield* Option.match(
    Option.filter(previous, (key) => key !== iconAssetId && !isAppCodeIconKey(key)),
    {
      onNone: () => Effect.void,
      onSome: (key) =>
        s3
          .deleteFile(key, APP_ICON_BUCKET)
          .pipe(
            Effect.catchTag("S3Error", (cause) =>
              Effect.logWarning("Failed to delete the previous app icon", { appId, cause }),
            ),
          ),
    },
  );

  return { iconAssetId };
});
