import type { MuxAsset, MuxDirectUpload, MuxStaticRenditionStatus, MuxTrack } from "./types";
import { Array, Option, pipe, Schema } from "effect";

const WirePlaybackIdSchema = Schema.Struct({
  id: Schema.String,
  policy: Schema.String,
});

export const WireTrackSchema = Schema.Struct({
  id: Schema.optional(Schema.String),
  type: Schema.optional(Schema.String),
  text_source: Schema.optional(Schema.String),
  status: Schema.optionalWith(Schema.Literal("preparing", "ready", "errored", "deleted"), {
    default: () => "preparing",
  }),
  language_code: Schema.optional(Schema.String),
});
export type WireTrack = typeof WireTrackSchema.Type;

const WireStaticRenditionsSchema = Schema.Struct({
  status: Schema.optional(Schema.Literal("ready", "preparing", "disabled", "errored")),
  files: Schema.optionalWith(
    Schema.Array(
      Schema.Struct({
        resolution: Schema.optional(Schema.String),
        status: Schema.optional(Schema.Literal("ready", "preparing", "skipped", "errored")),
      }),
    ),
    { default: () => [] },
  ),
});

export const WireAssetSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.Literal("preparing", "ready", "errored"),
  passthrough: Schema.optional(Schema.String),
  upload_id: Schema.optional(Schema.String),
  playback_ids: Schema.optionalWith(Schema.Array(WirePlaybackIdSchema), { default: () => [] }),
  duration: Schema.optional(Schema.Number),
  aspect_ratio: Schema.optional(Schema.String),
  resolution_tier: Schema.optional(Schema.String),
  errors: Schema.optional(Schema.Struct({ type: Schema.optional(Schema.String) })),
  tracks: Schema.optionalWith(Schema.Array(WireTrackSchema), { default: () => [] }),
  static_renditions: Schema.optional(WireStaticRenditionsSchema),
});
export type WireAsset = typeof WireAssetSchema.Type;

export const WireDirectUploadSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.Literal("waiting", "asset_created", "errored", "cancelled", "timed_out"),
  asset_id: Schema.optional(Schema.String),
  new_asset_settings: Schema.optional(
    Schema.Struct({ passthrough: Schema.optional(Schema.String) }),
  ),
});
export type WireDirectUpload = typeof WireDirectUploadSchema.Type;

const MuxTrackTypeSchema = Schema.Literal("video", "audio", "text");

const STATIC_RENDITION_STATUS: Record<
  "ready" | "preparing" | "disabled" | "skipped" | "errored",
  MuxStaticRenditionStatus
> = {
  ready: "ready",
  preparing: "pending",
  disabled: "skipped",
  skipped: "skipped",
  errored: "errored",
};

export const toMuxTrack = (track: WireTrack) =>
  Option.all({
    id: Option.fromNullable(track.id),
    type: Option.fromNullable(track.type).pipe(Option.filter(Schema.is(MuxTrackTypeSchema))),
  }).pipe(
    Option.map(
      ({ id, type }): MuxTrack => ({
        id,
        type,
        textSource: track.text_source ?? null,
        status: track.status,
        languageCode: track.language_code ?? null,
      }),
    ),
  );

const staticRenditionStatus = (renditions: WireAsset["static_renditions"]) =>
  pipe(
    Option.fromNullable(renditions),
    Option.flatMap((value) =>
      pipe(
        Array.findFirst(value.files, (file) => file.resolution === "highest"),
        Option.flatMapNullable((file) => file.status),
        Option.orElse(() => Option.fromNullable(value.status)),
      ),
    ),
    Option.match({
      onNone: () => "pending" as const,
      onSome: (status) => STATIC_RENDITION_STATUS[status],
    }),
  );

export const toMuxAsset = (asset: WireAsset): MuxAsset => ({
  id: asset.id,
  status: asset.status,
  passthrough: asset.passthrough ?? null,
  uploadId: asset.upload_id ?? null,
  signedPlaybackId: pipe(
    Array.findFirst(asset.playback_ids, (playbackId) => playbackId.policy === "signed"),
    Option.map((playbackId) => playbackId.id),
    Option.getOrNull,
  ),
  durationMs: pipe(
    Option.fromNullable(asset.duration),
    Option.filter(Number.isFinite),
    Option.map((seconds) => Math.round(seconds * 1000)),
    Option.getOrNull,
  ),
  aspectRatio: asset.aspect_ratio ?? null,
  resolutionTier: asset.resolution_tier ?? null,
  errorType: asset.errors?.type ?? null,
  tracks: Array.filterMap(asset.tracks, toMuxTrack),
  staticRenditionStatus: staticRenditionStatus(asset.static_renditions),
});

export const toMuxDirectUpload = (upload: WireDirectUpload): MuxDirectUpload => ({
  id: upload.id,
  status: upload.status,
  assetId: upload.asset_id ?? null,
  passthrough: upload.new_asset_settings?.passthrough ?? null,
});
