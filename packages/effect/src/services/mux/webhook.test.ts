import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { isKnownMuxEvent, MuxWebhookEventSchema } from "./webhook";

const envelope = (type: string, data: object) => ({
  type,
  id: `event-${type}`,
  created_at: "2026-09-25T10:00:00.000000Z",
  object: { type: "asset", id: "asset-1" },
  environment: { name: "Development", id: "env-1" },
  attempts: [],
  accessor: null,
  accessor_source: null,
  request_id: null,
  data,
});

const ASSET = {
  id: "asset-1",
  created_at: 1_727_000_000,
  status: "ready",
  duration: 4.2,
  passthrough: "file-1",
  upload_id: "upload-1",
  playback_ids: [{ id: "signed-1", policy: "signed" }],
  progress: { state: "completed", progress: 100 },
  tracks: [{ id: "text-1", type: "text", text_source: "generated_vod", status: "preparing" }],
};

const UPLOAD = {
  id: "upload-1",
  cors_origin: "https://app.example.com",
  status: "asset_created",
  timeout: 86_400,
  asset_id: "asset-1",
  new_asset_settings: { passthrough: "file-1", playback_policies: ["signed"] },
};

const TRACK = {
  id: "text-1",
  asset_id: "asset-1",
  type: "text",
  text_type: "subtitles",
  text_source: "generated_vod",
  status: "ready",
  language_code: "en",
  name: "Auto",
};

const STATIC_RENDITION = {
  id: "rendition-1",
  asset_id: "asset-1",
  name: "highest.mp4",
  resolution: "highest",
  status: "ready",
  ext: "mp4",
};

const decode = Schema.decodeUnknownSync(MuxWebhookEventSchema);

describe("MuxWebhookEventSchema", () => {
  it.each([
    ["video.upload.asset_created", UPLOAD],
    ["video.upload.errored", { ...UPLOAD, status: "errored" }],
    ["video.upload.cancelled", { ...UPLOAD, status: "cancelled" }],
    ["video.asset.created", { ...ASSET, status: "preparing" }],
    ["video.asset.updated", ASSET],
    ["video.asset.ready", ASSET],
    ["video.asset.errored", { ...ASSET, status: "errored", errors: { type: "invalid_input" } }],
    ["video.asset.track.ready", TRACK],
    ["video.asset.track.errored", { ...TRACK, status: "errored" }],
    ["video.asset.static_rendition.ready", STATIC_RENDITION],
    ["video.asset.static_rendition.errored", { ...STATIC_RENDITION, status: "errored" }],
    ["video.asset.static_rendition.skipped", { ...STATIC_RENDITION, status: "skipped" }],
    ["video.asset.deleted", ASSET],
  ])("decodes %s as a known event", (type, data) => {
    const event = decode(envelope(type, data));

    expect(event.type).toBe(type);
    expect(event.id).toBe(`event-${type}`);
    expect(isKnownMuxEvent(event)).toBe(true);
  });

  it("keeps the fields the dispatcher reads", () => {
    const upload = decode(envelope("video.upload.asset_created", UPLOAD));
    const track = decode(envelope("video.asset.track.ready", TRACK));

    expect(upload).toMatchObject({
      data: { id: "upload-1", asset_id: "asset-1", new_asset_settings: { passthrough: "file-1" } },
    });
    expect(track).toMatchObject({
      data: { id: "text-1", asset_id: "asset-1", text_source: "generated_vod", status: "ready" },
    });
  });

  it("decodes an unknown event type through the fallback", () => {
    const event = decode(envelope("video.live_stream.idle", { id: "stream-1" }));

    expect(event).toEqual({
      type: "video.live_stream.idle",
      id: "event-video.live_stream.idle",
      created_at: "2026-09-25T10:00:00.000000Z",
    });
    expect(isKnownMuxEvent(event)).toBe(false);
  });

  it("rejects a known event whose data is malformed instead of treating it as unknown", () => {
    const result = Schema.decodeUnknownEither(MuxWebhookEventSchema)(
      envelope("video.asset.ready", { id: "asset-1" }),
    );

    expect(Either.isLeft(result)).toBe(true);
  });
});
