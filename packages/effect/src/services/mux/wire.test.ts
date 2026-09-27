import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { toMuxAsset, toMuxDirectUpload, WireAssetSchema, WireDirectUploadSchema } from "./wire";

const decodeAsset = (value: unknown) =>
  toMuxAsset(Schema.decodeUnknownSync(WireAssetSchema)(value));
const decodeUpload = (value: unknown) =>
  toMuxDirectUpload(Schema.decodeUnknownSync(WireDirectUploadSchema)(value));

const READY_ASSET = {
  id: "asset-1",
  created_at: "1727000000",
  status: "ready",
  duration: 12.3456,
  max_resolution_tier: "1080p",
  resolution_tier: "1080p",
  aspect_ratio: "16:9",
  encoding_tier: "baseline",
  video_quality: "basic",
  master_access: "none",
  passthrough: "file-1",
  upload_id: "upload-1",
  playback_ids: [
    { id: "public-1", policy: "public" },
    { id: "signed-1", policy: "signed" },
  ],
  tracks: [
    { id: "video-1", type: "video", max_width: 1920, max_height: 1080, duration: 12.3 },
    { id: "audio-1", type: "audio", status: "ready", primary: true },
    {
      id: "text-1",
      type: "text",
      text_type: "subtitles",
      text_source: "generated_vod",
      status: "ready",
      language_code: "en",
      name: "Auto",
    },
  ],
  static_renditions: {
    files: [{ id: "rendition-1", name: "highest.mp4", resolution: "highest", status: "ready" }],
  },
};

describe("toMuxAsset", () => {
  it("maps a ready asset", () => {
    expect(decodeAsset(READY_ASSET)).toEqual({
      id: "asset-1",
      status: "ready",
      passthrough: "file-1",
      uploadId: "upload-1",
      signedPlaybackId: "signed-1",
      durationMs: 12_346,
      aspectRatio: "16:9",
      resolutionTier: "1080p",
      errorType: null,
      tracks: [
        { id: "video-1", type: "video", textSource: null, status: "preparing", languageCode: null },
        { id: "audio-1", type: "audio", textSource: null, status: "ready", languageCode: null },
        {
          id: "text-1",
          type: "text",
          textSource: "generated_vod",
          status: "ready",
          languageCode: "en",
        },
      ],
      staticRenditionStatus: "ready",
    });
  });

  it("maps a preparing asset with nothing known yet", () => {
    expect(decodeAsset({ id: "asset-2", status: "preparing", upload_id: "upload-2" })).toEqual({
      id: "asset-2",
      status: "preparing",
      passthrough: null,
      uploadId: "upload-2",
      signedPlaybackId: null,
      durationMs: null,
      aspectRatio: null,
      resolutionTier: null,
      errorType: null,
      tracks: [],
      staticRenditionStatus: "pending",
    });
  });

  it("maps an errored asset", () => {
    const asset = decodeAsset({
      id: "asset-3",
      status: "errored",
      passthrough: "file-3",
      errors: { type: "invalid_input", messages: ["The file could not be read"] },
      static_renditions: { status: "errored" },
    });

    expect(asset.status).toBe("errored");
    expect(asset.errorType).toBe("invalid_input");
    expect(asset.staticRenditionStatus).toBe("errored");
  });

  it("reads the rendition status from the asset when no highest file is listed", () => {
    expect(
      decodeAsset({ ...READY_ASSET, static_renditions: { status: "disabled" } }),
    ).toMatchObject({
      staticRenditionStatus: "skipped",
    });
    expect(
      decodeAsset({
        ...READY_ASSET,
        static_renditions: { files: [{ resolution: "highest", status: "preparing" }] },
      }),
    ).toMatchObject({ staticRenditionStatus: "pending" });
  });

  it("drops tracks without an id or with an unknown type", () => {
    const asset = decodeAsset({
      ...READY_ASSET,
      tracks: [{ type: "text" }, { id: "x", type: "hologram" }, { id: "a", type: "audio" }],
    });

    expect(asset.tracks.map((track) => track.id)).toEqual(["a"]);
  });
});

describe("toMuxDirectUpload", () => {
  const upload = (status: string, extra: object = {}) => ({
    id: "upload-1",
    cors_origin: "https://app.example.com",
    status,
    timeout: 86_400,
    new_asset_settings: { passthrough: "file-1", playback_policies: ["signed"] },
    ...extra,
  });

  it("maps a waiting upload", () => {
    expect(decodeUpload(upload("waiting", { url: "https://storage.example.com/put" }))).toEqual({
      id: "upload-1",
      status: "waiting",
      assetId: null,
      passthrough: "file-1",
    });
  });

  it("maps an upload whose asset exists", () => {
    expect(decodeUpload(upload("asset_created", { asset_id: "asset-1" }))).toEqual({
      id: "upload-1",
      status: "asset_created",
      assetId: "asset-1",
      passthrough: "file-1",
    });
  });

  it.each(["errored", "cancelled", "timed_out"] as const)("maps a %s upload", (status) => {
    expect(decodeUpload(upload(status)).status).toBe(status);
  });

  it("maps an upload without asset settings", () => {
    expect(decodeUpload({ id: "upload-2", status: "waiting" }).passthrough).toBeNull();
  });
});
