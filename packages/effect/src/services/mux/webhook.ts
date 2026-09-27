import { Array, Schema } from "effect";
import { WireAssetSchema, WireDirectUploadSchema } from "./wire";

export const MuxWebhookTrackSchema = Schema.Struct({
  id: Schema.String,
  asset_id: Schema.String,
  type: Schema.optional(Schema.String),
  text_source: Schema.optional(Schema.String),
  status: Schema.optionalWith(Schema.Literal("preparing", "ready", "errored", "deleted"), {
    default: () => "preparing",
  }),
  language_code: Schema.optional(Schema.String),
});

export const MuxWebhookStaticRenditionSchema = Schema.Struct({
  id: Schema.String,
  asset_id: Schema.String,
  status: Schema.Literal("ready", "preparing", "skipped", "errored"),
});

const muxEvent = <Type extends string, Data extends Schema.Schema.Any>(type: Type, data: Data) =>
  Schema.Struct({
    type: Schema.Literal(type),
    id: Schema.String,
    created_at: Schema.String,
    data,
  });

const KnownMuxWebhookEventSchema = Schema.Union(
  muxEvent("video.upload.asset_created", WireDirectUploadSchema),
  muxEvent("video.upload.errored", WireDirectUploadSchema),
  muxEvent("video.upload.cancelled", WireDirectUploadSchema),
  muxEvent("video.asset.created", WireAssetSchema),
  muxEvent("video.asset.updated", WireAssetSchema),
  muxEvent("video.asset.ready", WireAssetSchema),
  muxEvent("video.asset.errored", WireAssetSchema),
  muxEvent("video.asset.track.ready", MuxWebhookTrackSchema),
  muxEvent("video.asset.track.errored", MuxWebhookTrackSchema),
  muxEvent("video.asset.static_rendition.ready", MuxWebhookStaticRenditionSchema),
  muxEvent("video.asset.static_rendition.errored", MuxWebhookStaticRenditionSchema),
  muxEvent("video.asset.static_rendition.skipped", MuxWebhookStaticRenditionSchema),
  muxEvent("video.asset.deleted", WireAssetSchema),
);
export type KnownMuxWebhookEvent = typeof KnownMuxWebhookEventSchema.Type;

const KNOWN_MUX_EVENT_TYPES = Array.map(
  KnownMuxWebhookEventSchema.members,
  (member) => member.fields.type.literals[0],
);

const isKnownMuxEventType = (type: string) => Array.contains(KNOWN_MUX_EVENT_TYPES, type);

const UnknownMuxWebhookEventSchema = Schema.Struct({
  type: Schema.String.pipe(Schema.filter((type) => !isKnownMuxEventType(type))),
  id: Schema.String,
  created_at: Schema.String,
});

export const MuxWebhookEventSchema = Schema.Union(
  KnownMuxWebhookEventSchema,
  UnknownMuxWebhookEventSchema,
);
export type MuxWebhookEvent = typeof MuxWebhookEventSchema.Type;

export const isKnownMuxEvent = (event: MuxWebhookEvent): event is KnownMuxWebhookEvent =>
  isKnownMuxEventType(event.type);
