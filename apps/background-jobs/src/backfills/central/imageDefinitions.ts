import type { TransformTarget } from "#exports/transformImage";
import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION, stripKnownCdnPrefixes } from "@reintersect/effect/imageVariants";
import { Effect, Match, Option, Schema } from "effect";
import { captioningActive } from "#assets/caption";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import {
  CUSTOM_EMOJI_CAPTION_JOB_OPTIONS,
  captionCustomEmojiDeduplicationId,
} from "#exports/customEmojiCaption";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { IMAGE_TRANSFORM_JOB_OPTIONS, transformDeduplicationId } from "#exports/transformImage";
import { TRANSFORMABLE_UPLOAD_WHERE } from "#jobs/reconcileImageTransforms";
import { defineBackfill } from "./definition";
import { discoverImageTransforms, workspaceFilter } from "./mediaDiscovery";
import { mediaJobState } from "./mediaProcessing";
import { BackfillItemFailed } from "./types";

interface ScheduleTransformOptions {
  readonly request: ProcessBackfillOptions;
  readonly target: TransformTarget;
  readonly image?: string;
}

const processTransform = Effect.fn("backfills.images.transform")(function* ({
  request,
  target,
  image,
}: ScheduleTransformOptions) {
  const jobs = yield* BackgroundJobs;

  const state = yield* mediaJobState(request, "transform-image");

  if (state === "active")
    return { status: "pending", checkpoint: request.checkpoint ?? {} } as const;
  if (state === "completed")
    return { status: "skipped", reason: "image_could_not_be_transformed" } as const;

  const job = yield* jobs("transform-image", {
    payload: { target },
    ...IMAGE_TRANSFORM_JOB_OPTIONS,
    idempotencyKey: `backfill-${request.itemId}-transform`,
    deduplication: { id: transformDeduplicationId(target, image) },
    removeOnComplete: { age: 172_800 },
    removeOnFail: { age: 172_800 },
  });

  if (!job.id) return yield* new BackfillItemFailed({ code: "queue_job_id_missing" });

  return {
    status: "pending",
    checkpoint: { queue: "transform-image", jobId: job.id, itemId: request.itemId },
  } as const;
});

const processEmojiCaption = Effect.fn("backfills.images.caption")(function* (
  request: ProcessBackfillOptions,
  image: string,
) {
  const jobs = yield* BackgroundJobs;

  const state = yield* mediaJobState(request, "caption-custom-emoji");

  if (state === "active")
    return { status: "pending", checkpoint: request.checkpoint ?? {} } as const;
  if (state === "completed") return { status: "skipped", reason: "caption_unavailable" } as const;

  const job = yield* jobs("caption-custom-emoji", {
    payload: { id: request.target.id },
    ...CUSTOM_EMOJI_CAPTION_JOB_OPTIONS,
    idempotencyKey: `backfill-${request.itemId}-caption`,
    deduplication: { id: captionCustomEmojiDeduplicationId(request.target.id, image) },
    removeOnComplete: { age: 172_800 },
    removeOnFail: { age: 172_800 },
  });

  if (!job.id) return yield* new BackfillItemFailed({ code: "queue_job_id_missing" });

  return {
    status: "pending",
    checkpoint: { queue: "caption-custom-emoji", jobId: job.id, itemId: request.itemId },
  } as const;
});

const processFileImage = Effect.fn("backfills.images.file")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload
    .findFirst({
      where: {
        ...TRANSFORMABLE_UPLOAD_WHERE,
        id: request.target.id,
        createdAt: { lte: request.cutoff },
        member: { organizationId: workspaceFilter(request.scope) },
      },
      select: { transformRevision: true, transformStatus: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(file))
    return { status: "skipped", reason: "missing_or_no_longer_eligible" } as const;
  if (file.value.transformRevision >= LADDER_REVISION) {
    if (file.value.transformStatus === "Skipped")
      return { status: "skipped", reason: "unsupported_image" } as const;
    if (file.value.transformStatus === "Completed") return { status: "succeeded" } as const;
  }

  return yield* processTransform({
    request,
    target: { _tag: "file", fileUploadId: request.target.id },
  });
});

const EntityKind = Schema.Literal(
  "app",
  "app-stream",
  "member-banner",
  "org",
  "team",
  "user",
  "emoji",
);

const processEntityImage = Effect.fn("backfills.images.entity")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  const kind = yield* Schema.decodeUnknown(EntityKind)(request.target.kind);
  const organizationId = workspaceFilter(request.scope);
  const where = { id: request.target.id, createdAt: { lte: request.cutoff } };
  const select = { image: true, imageTransformedAt: true } as const;
  const loaded = yield* Match.value(kind).pipe(
    Match.when("member-banner", () =>
      db.memberProfile
        .findFirst({
          where: {
            memberId: request.target.id,
            createdAt: where.createdAt,
            member: { organizationId },
          },
          select: { bannerImage: true, bannerTransformedAt: true },
        })
        .pipe(
          Effect.map((row) =>
            row === null
              ? null
              : {
                  image: row.bannerImage,
                  imageTransformedAt: row.bannerTransformedAt,
                  captionedAt: null,
                },
          ),
        ),
    ),
    Match.when("app-stream", () =>
      db.appStream
        .findFirst({
          where: { ...where, team: { orgId: organizationId } },
          select: { avatarKey: true, avatarTransformedAt: true },
        })
        .pipe(
          Effect.map((row) =>
            row === null
              ? null
              : {
                  image: row.avatarKey,
                  imageTransformedAt: row.avatarTransformedAt,
                  captionedAt: null,
                },
          ),
        ),
    ),
    Match.when("app", () =>
      db.app
        .findFirst({
          where: { ...where, organizationId },
          select: { iconAssetId: true, iconTransformedAt: true },
        })
        .pipe(
          Effect.map((row) =>
            row === null
              ? null
              : {
                  image: row.iconAssetId,
                  imageTransformedAt: row.iconTransformedAt,
                  captionedAt: null,
                },
          ),
        ),
    ),
    Match.when("org", () =>
      db.organization
        .findFirst({
          where: { ...where, AND: [{ id: organizationId }] },
          select: { logo: true, imageTransformedAt: true },
        })
        .pipe(
          Effect.map((row) =>
            row === null
              ? null
              : {
                  image: row.logo,
                  imageTransformedAt: row.imageTransformedAt,
                  captionedAt: null,
                },
          ),
        ),
    ),
    Match.when("team", () =>
      db.team
        .findFirst({
          where: { ...where, orgId: organizationId },
          select,
        })
        .pipe(Effect.map((row) => (row === null ? null : { ...row, captionedAt: null }))),
    ),
    Match.when("user", () =>
      db.user
        .findFirst({
          where: {
            ...where,
            members: request.scope.kind === "all" ? undefined : { some: { organizationId } },
          },
          select,
        })
        .pipe(Effect.map((row) => (row === null ? null : { ...row, captionedAt: null }))),
    ),
    Match.when("emoji", () =>
      db.customEmoji.findFirst({
        where: { ...where, organizationId, deletedAt: null },
        select: { ...select, captionedAt: true },
      }),
    ),
    Match.exhaustive,
    Effect.map(Option.fromNullable),
  );

  if (Option.isNone(loaded))
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

  const { image, imageTransformedAt, captionedAt } = loaded.value;

  if (image === null) return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  if (image !== request.target.attributes.image)
    return { status: "skipped", reason: "image_replaced" } as const;

  const prefixes = yield* knownCdnPrefixes;

  if (Option.isNone(stripKnownCdnPrefixes(image, prefixes)))
    return { status: "skipped", reason: "external_image" } as const;
  if (imageTransformedAt === null)
    return yield* processTransform({
      request,
      target: { _tag: kind, id: request.target.id },
      image,
    });
  if (kind !== "emoji" || captionedAt !== null) return { status: "succeeded" } as const;

  const captions = yield* captioningActive;

  if (!captions) return { status: "succeeded" } as const;

  return yield* processEmojiCaption(request, image);
});

export const ImageTransformBackfill = defineBackfill({
  id: "image-transforms",
  title: "Image transforms",
  description:
    "Generate missing attachment, workspace, circle, member avatar and banner, app stream avatar, app icon and custom emoji images and eligible emoji captions.",
  completion: "Required image derivatives and eligible emoji captions are persisted.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverImageTransforms,
  process: (request) =>
    request.target.kind === "file" ? processFileImage(request) : processEntityImage(request),
});
