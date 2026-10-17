import type { FileUpload, Prisma } from "@reintersect/database";
import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { GenericError, ImageTransformError, S3Error } from "@reintersect/effect/errors";
import type { PlannedVariant } from "@reintersect/effect/imageVariants";
import type {
  DeleteFilesOptions,
  ImageTransformService,
  UploadFileOptions,
} from "@reintersect/effect/services";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { SearchSyncSchedulerService } from "#services/searchSync";
import type { VideoMediaError } from "#services/videoMedia";
import { createHash } from "node:crypto";
import { Match, Option, Schema } from "effect";

const DEDUPLICATION_KEY_HASH_LENGTH = 16;

const EntityTargetFields = {
  id: Schema.String,
  previousImageKey: Schema.optional(Schema.String),
};

export const TransformTargetSchema = Schema.Union(
  Schema.TaggedStruct("user", EntityTargetFields),
  Schema.TaggedStruct("org", EntityTargetFields),
  Schema.TaggedStruct("team", EntityTargetFields),
  Schema.TaggedStruct("member-banner", EntityTargetFields),
  Schema.TaggedStruct("app-stream", EntityTargetFields),
  Schema.TaggedStruct("app", EntityTargetFields),
  Schema.TaggedStruct("emoji", EntityTargetFields),
  Schema.TaggedStruct("file", { fileUploadId: Schema.String }),
  Schema.TaggedStruct("link", {
    webPageId: Schema.String,
    previousImageKey: Schema.optional(Schema.String),
    previousImageWidth: Schema.optional(Schema.Int),
  }),
  Schema.TaggedStruct("favicon", {
    faviconId: Schema.String,
    previousImageKey: Schema.optional(Schema.String),
  }),
);

export type TransformTarget = Schema.Schema.Type<typeof TransformTargetSchema>;

export type TransformFileTarget = Extract<TransformTarget, { readonly _tag: "file" }>;

export type TransformEntityTarget = Extract<
  TransformTarget,
  {
    readonly _tag: "app" | "app-stream" | "emoji" | "member-banner" | "org" | "team" | "user";
  }
>;

export type TransformWebTarget = Extract<TransformTarget, { readonly _tag: "favicon" | "link" }>;

export type TransformStampedEntityTarget = Exclude<
  TransformEntityTarget,
  { readonly _tag: "emoji" }
>;

export const transformTargetId = (target: TransformTarget) =>
  Match.value(target).pipe(
    Match.tag("file", ({ fileUploadId }) => fileUploadId),
    Match.tag("app", "app-stream", "emoji", "member-banner", "org", "team", "user", ({ id }) => id),
    Match.tag("link", ({ webPageId }) => webPageId),
    Match.tag("favicon", ({ faviconId }) => faviconId),
    Match.exhaustive,
  );

const entityImageKeyPrefix = (
  target: Exclude<TransformEntityTarget, { readonly _tag: "app" | "app-stream" }>,
) =>
  Match.value(target).pipe(
    Match.tag("user", ({ id }) => `userProfiles/${id}/`),
    Match.tag("org", ({ id }) => `orgProfiles/${id}/`),
    Match.tag("team", ({ id }) => `${id}/banner/`),
    Match.tag("member-banner", ({ id }) => `${id}/profile-banner/`),
    Match.tag("emoji", ({ id }) => `customEmoji/${id}/`),
    Match.exhaustive,
  );

export const isOwnEntityImageKey = (target: TransformEntityTarget, key: string) =>
  Match.value(target).pipe(
    Match.tag("app-stream", ({ id }) => {
      const [teamId] = key.split("/");

      return key.startsWith(`${teamId}/app-stream/${id}/`);
    }),
    Match.tag(
      "app",
      ({ id }) => key.startsWith(`appIcons/${id}/`) && !key.startsWith(`appIcons/${id}/code/`),
    ),
    Match.orElse((entity) => key.startsWith(entityImageKeyPrefix(entity))),
  );

const webImageKeyPrefix = (target: TransformWebTarget) =>
  Match.value(target).pipe(
    Match.tag("link", ({ webPageId }) => `web/pages/${webPageId}/`),
    Match.tag("favicon", ({ faviconId }) => `web/favicons/${faviconId}/`),
    Match.exhaustive,
  );

export const isOwnWebImageKey = (target: TransformWebTarget, key: string) =>
  key.startsWith(webImageKeyPrefix(target));

export const transformDeduplicationId = (target: TransformTarget, imageKey?: string) => {
  const base = `transform-image:${transformTargetId(target)}`;

  return Option.match(Option.fromNullable(imageKey), {
    onNone: () => base,
    onSome: (key) =>
      `${base}:${createHash("sha256").update(key).digest("hex").slice(0, DEDUPLICATION_KEY_HASH_LENGTH)}`,
  });
};

export type UploadObjectRef = Pick<FileUpload, "bucket" | "objectUrl">;

export type FileTransformRecord = Pick<
  FileUpload,
  "bucket" | "fileName" | "fileSize" | "id" | "mimeType" | "objectUrl" | "status" | "width"
> & {
  readonly member: { readonly organizationId: string };
  readonly videoAsset: Prisma.VideoAssetGetPayload<{
    select: { durationMs: true; playbackId: true; status: true };
  }> | null;
};

export interface PosterFrameSource {
  readonly playbackId: string;
  readonly durationMs: number | null;
}

export interface CompleteFileTransformOptions {
  readonly fileId: string;
  readonly width: number;
  readonly height: number;
  readonly blurhash: string;
  readonly imageAnimated: boolean;
  readonly pageCount?: number;
  readonly renderedPageCount?: number;
  readonly transformedAt: Date;
}

export interface StampEntityImageOptions {
  readonly expectedImage: string;
  readonly target: TransformStampedEntityTarget;
  readonly transformedAt: Date;
}

export interface StampCustomEmojiImageOptions {
  readonly id: string;
  readonly expectedImage: string;
  readonly transformedAt: Date;
  readonly imageAnimated: boolean;
  readonly colourMap: Option.Option<EmojiColourMap>;
}

export interface WebImageRecord {
  readonly key: string;
  readonly width: number | null;
  readonly transformedAt: Date | null;
}

export interface StampWebImageOptions {
  readonly expectedKey: string;
  readonly target: TransformWebTarget;
  readonly transformedAt: Date;
}

export interface TransformImageDatabase {
  readonly loadFileUpload: (
    fileUploadId: string,
  ) => Effect.Effect<Option.Option<FileTransformRecord>, GenericError>;
  readonly skipFileTransform: (fileUploadId: string) => Effect.Effect<number, GenericError>;
  readonly completeFileTransform: (
    options: CompleteFileTransformOptions,
  ) => Effect.Effect<number, GenericError>;
  readonly loadEntityImage: (
    target: TransformEntityTarget,
  ) => Effect.Effect<Option.Option<string>, GenericError>;
  readonly stampEntityImage: (
    options: StampEntityImageOptions,
  ) => Effect.Effect<number, GenericError>;
  readonly stampCustomEmojiImage: (
    options: StampCustomEmojiImageOptions,
  ) => Effect.Effect<number, GenericError>;
  readonly loadWebImage: (
    target: TransformWebTarget,
  ) => Effect.Effect<Option.Option<WebImageRecord>, GenericError>;
  readonly stampWebImage: (options: StampWebImageOptions) => Effect.Effect<number, GenericError>;
}

export interface ScheduleEmojiCaptionOptions {
  readonly id: string;
  readonly image: string;
}

export interface TransformImageCapabilities {
  readonly cdnPrefixes: ReadonlyArray<string>;
  readonly database: TransformImageDatabase;
  readonly read: (object: UploadObjectRef) => Effect.Effect<Uint8Array, S3Error>;
  readonly readPosterFrame: (
    source: PosterFrameSource,
  ) => Effect.Effect<Uint8Array, VideoMediaError>;
  readonly upload: (options: UploadFileOptions) => Effect.Effect<unknown, S3Error>;
  readonly deleteKeys: (options: DeleteFilesOptions) => Effect.Effect<void, S3Error>;
  readonly probe: ImageTransformService["probe"];
  readonly render: ImageTransformService["renderVariant"];
  readonly encodeBlurhash: ImageTransformService["encodeBlurhash"];
  readonly colourMap: (
    source: Uint8Array,
  ) => Effect.Effect<Option.Option<EmojiColourMap>, ImageTransformError>;
  readonly scheduleEmojiCaption: (
    options: ScheduleEmojiCaptionOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleAssetSync: SearchSyncSchedulerService["scheduleAssetSync"];
}

export interface RunTransformImageOptions extends TransformImageCapabilities {
  readonly target: TransformTarget;
}

export type VariantBucket = "apollo" | "aphrodite";

export interface KeyedVariant {
  readonly planned: PlannedVariant;
  readonly key: string;
}

export interface RenderVariantLadderOptions {
  readonly bucket: VariantBucket;
  readonly capabilities: TransformImageCapabilities;
  readonly source: Uint8Array;
  readonly variants: ReadonlyArray<KeyedVariant>;
}
