import type { PrismaService } from "@reintersect/database";
import type {
  CompleteFileTransformOptions,
  StampCustomEmojiImageOptions,
  StampEntityImageOptions,
  StampWebImageOptions,
  TransformEntityTarget,
  TransformImageDatabase,
  TransformWebTarget,
} from "./types";
import { GenericError } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { Effect, Match, Option } from "effect";

const failDatabase = (message: string) => Effect.fail(new GenericError({ message }));

const writeFailure = (message: string) => {
  const fail = () => failDatabase(message);

  return {
    PrismaConnectionError: fail,
    PrismaDbConstraintError: fail,
    PrismaForeignKeyConstraintError: fail,
    PrismaInputValidationError: fail,
    PrismaMissingRequiredValueError: fail,
    PrismaTransactionConflictError: fail,
    PrismaUniqueConstraintError: fail,
    PrismaValueOutOfRangeError: fail,
    PrismaValueTooLongError: fail,
  };
};

export const makeTransformImageDatabase = (db: PrismaService): TransformImageDatabase => {
  const loadFileUpload = Effect.fn("TransformImageJob.loadFile")(function* (fileUploadId: string) {
    const file = yield* db.fileUpload
      .findUnique({
        where: { id: fileUploadId },
        select: {
          bucket: true,
          fileName: true,
          fileSize: true,
          id: true,
          member: { select: { organizationId: true } },
          mimeType: true,
          objectUrl: true,
          status: true,
          videoAsset: { select: { durationMs: true, playbackId: true, status: true } },
          width: true,
        },
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          failDatabase("Failed to load a file upload awaiting transformation."),
        ),
      );

    return Option.fromNullable(file);
  });

  const skipFileTransform = Effect.fn("TransformImageJob.skipFileRow")(function* (
    fileUploadId: string,
  ) {
    const skipped = yield* db.fileUpload
      .updateMany({
        where: { id: fileUploadId, status: "Uploaded" },
        data: { transformStatus: "Skipped", transformRevision: LADDER_REVISION },
      })
      .pipe(Effect.catchTags(writeFailure("Failed to mark a file upload as skipped.")));

    return skipped.count;
  });

  const completeFileTransform = Effect.fn("TransformImageJob.completeFileRow")(function* ({
    fileId,
    width,
    height,
    blurhash,
    imageAnimated,
    pageCount,
    renderedPageCount,
    transformedAt,
  }: CompleteFileTransformOptions) {
    const completed = yield* db.fileUpload
      .updateMany({
        where: { id: fileId, status: "Uploaded" },
        data: {
          blurhash,
          height,
          imageAnimated,
          pageCount,
          renderedPageCount,
          transformRevision: LADDER_REVISION,
          transformStatus: "Completed",
          transformedAt,
          width,
        },
      })
      .pipe(Effect.catchTags(writeFailure("Failed to record a transformed file upload.")));

    return completed.count;
  });

  const loadEntityImage = Effect.fn("TransformImageJob.loadEntity")(function* (
    target: TransformEntityTarget,
  ) {
    const stored = yield* Match.value(target).pipe(
      Match.tag("member-banner", ({ id }) =>
        db.memberProfile
          .findUnique({ where: { memberId: id }, select: { bannerImage: true } })
          .pipe(Effect.map((profile) => profile?.bannerImage)),
      ),
      Match.tag("app-stream", ({ id }) =>
        db.appStream
          .findUnique({ where: { id }, select: { avatarKey: true } })
          .pipe(Effect.map((stream) => stream?.avatarKey)),
      ),
      Match.tag("app", ({ id }) =>
        db.app
          .findUnique({ where: { id }, select: { iconAssetId: true } })
          .pipe(Effect.map((app) => app?.iconAssetId)),
      ),
      Match.tag("org", ({ id }) =>
        db.organization
          .findUnique({ where: { id }, select: { logo: true } })
          .pipe(Effect.map((org) => org?.logo)),
      ),
      Match.tag("team", ({ id }) =>
        db.team
          .findUnique({ where: { id }, select: { image: true } })
          .pipe(Effect.map((team) => team?.image)),
      ),
      Match.tag("user", ({ id }) =>
        db.user
          .findUnique({ where: { id }, select: { image: true } })
          .pipe(Effect.map((user) => user?.image)),
      ),
      Match.tag("emoji", ({ id }) =>
        db.customEmoji
          .findUnique({ where: { id }, select: { image: true } })
          .pipe(Effect.map((emoji) => emoji?.image)),
      ),
      Match.exhaustive,
      Effect.catchTag("PrismaConnectionError", () =>
        failDatabase("Failed to load an entity image awaiting transformation."),
      ),
    );

    return Option.fromNullable(stored);
  });

  const stampEntityImage = Effect.fn("TransformImageJob.stampEntityRow")(function* ({
    expectedImage,
    target,
    transformedAt,
  }: StampEntityImageOptions) {
    const stamped = yield* Match.value(target).pipe(
      Match.tag("member-banner", ({ id }) =>
        db.memberProfile.updateMany({
          where: { memberId: id, bannerImage: expectedImage },
          data: { bannerTransformedAt: transformedAt },
        }),
      ),
      Match.tag("app-stream", ({ id }) =>
        db.appStream.updateMany({
          where: { id, avatarKey: expectedImage },
          data: { avatarTransformedAt: transformedAt },
        }),
      ),
      Match.tag("app", ({ id }) =>
        db.app.updateMany({
          where: { id, iconAssetId: expectedImage },
          data: { iconTransformedAt: transformedAt },
        }),
      ),
      Match.tag("org", ({ id }) =>
        db.organization.updateMany({
          where: { id, logo: expectedImage },
          data: { imageTransformedAt: transformedAt },
        }),
      ),
      Match.tag("team", ({ id }) =>
        db.team.updateMany({
          where: { id, image: expectedImage },
          data: { imageTransformedAt: transformedAt },
        }),
      ),
      Match.tag("user", ({ id }) =>
        db.user.updateMany({
          where: { id, image: expectedImage },
          data: { imageTransformedAt: transformedAt },
        }),
      ),
      Match.exhaustive,
      Effect.catchTags(writeFailure("Failed to stamp a transformed entity image.")),
    );

    return stamped.count;
  });

  const stampCustomEmojiImage = Effect.fn("TransformImageJob.stampCustomEmojiRow")(function* ({
    id,
    expectedImage,
    transformedAt,
    imageAnimated,
    colourMap,
  }: StampCustomEmojiImageOptions) {
    const stamped = yield* db.customEmoji
      .updateMany({
        where: { id, image: expectedImage },
        data: {
          imageTransformedAt: transformedAt,
          imageAnimated,
          ...Option.match(colourMap, { onNone: () => ({}), onSome: (map) => ({ colourMap: map }) }),
        },
      })
      .pipe(Effect.catchTags(writeFailure("Failed to stamp a transformed custom emoji.")));

    return stamped.count;
  });

  const loadWebImage = Effect.fn("TransformImageJob.loadWeb")(function* (
    target: TransformWebTarget,
  ) {
    return yield* Match.value(target).pipe(
      Match.tag("link", ({ webPageId }) =>
        db.webPage
          .findUnique({
            where: { id: webPageId },
            select: { imageKey: true, imageTransformedAt: true, imageWidth: true },
          })
          .pipe(
            Effect.map((page) =>
              Option.fromNullable(page).pipe(
                Option.flatMap(({ imageKey, imageTransformedAt, imageWidth }) =>
                  Option.map(Option.fromNullable(imageKey), (key) => ({
                    key,
                    transformedAt: imageTransformedAt,
                    width: imageWidth,
                  })),
                ),
              ),
            ),
          ),
      ),
      Match.tag("favicon", ({ faviconId }) =>
        db.webFavicon
          .findUnique({
            where: { id: faviconId },
            select: { iconKey: true, transformedAt: true, width: true },
          })
          .pipe(
            Effect.map((favicon) =>
              Option.fromNullable(favicon).pipe(
                Option.flatMap(({ iconKey, transformedAt, width }) =>
                  Option.map(Option.fromNullable(iconKey), (key) => ({
                    key,
                    transformedAt,
                    width,
                  })),
                ),
              ),
            ),
          ),
      ),
      Match.exhaustive,
      Effect.catchTag("PrismaConnectionError", () =>
        failDatabase("Failed to load a web image awaiting transformation."),
      ),
    );
  });

  const stampWebImage = Effect.fn("TransformImageJob.stampWebRow")(function* ({
    expectedKey,
    target,
    transformedAt,
  }: StampWebImageOptions) {
    const stamped = yield* Match.value(target).pipe(
      Match.tag("link", ({ webPageId }) =>
        db.webPage.updateMany({
          where: { id: webPageId, imageKey: expectedKey },
          data: { imageTransformedAt: transformedAt },
        }),
      ),
      Match.tag("favicon", ({ faviconId }) =>
        db.webFavicon.updateMany({
          where: { id: faviconId, iconKey: expectedKey },
          data: { transformedAt },
        }),
      ),
      Match.exhaustive,
      Effect.catchTags(writeFailure("Failed to stamp a transformed web image.")),
    );

    return stamped.count;
  });

  return {
    loadFileUpload,
    skipFileTransform,
    completeFileTransform,
    loadEntityImage,
    stampEntityImage,
    stampCustomEmojiImage,
    loadWebImage,
    stampWebImage,
  };
};
