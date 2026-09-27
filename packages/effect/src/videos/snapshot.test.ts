import type { MuxAsset, MuxTrack } from "#services/mux/index";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  assetSnapshotPatch,
  durationBucket,
  errorMessageFor,
  failureReasonFor,
  generatedTranscriptTrack,
  orientationFor,
} from "./snapshot";

const GENERATED_TRACK: MuxTrack = {
  id: "track-generated",
  type: "text",
  textSource: "generated_vod",
  status: "ready",
  languageCode: "en",
};

const ASSET: MuxAsset = {
  id: "asset-1",
  status: "ready",
  passthrough: "file_1",
  uploadId: "upload-1",
  signedPlaybackId: "playback-1",
  durationMs: 95_000,
  aspectRatio: "16:9",
  resolutionTier: "1080p",
  errorType: null,
  tracks: [
    { id: "track-video", type: "video", textSource: null, status: "ready", languageCode: null },
    { ...GENERATED_TRACK, id: "track-uploaded", textSource: "uploaded" },
    GENERATED_TRACK,
  ],
  staticRenditionStatus: "skipped",
};

describe("assetSnapshotPatch", () => {
  it.each([
    ["ready", "Ready"],
    ["preparing", "Preparing"],
    ["errored", "Errored"],
  ] as const)("maps the %s asset status to %s", (status, expected) => {
    expect(assetSnapshotPatch({ ...ASSET, status }).status).toBe(expected);
  });

  it.each([
    ["pending", "Pending"],
    ["ready", "Ready"],
    ["skipped", "Skipped"],
    ["errored", "Errored"],
  ] as const)("maps the %s static rendition to %s", (staticRenditionStatus, expected) => {
    expect(assetSnapshotPatch({ ...ASSET, staticRenditionStatus }).staticRenditionStatus).toBe(
      expected,
    );
  });

  it("copies playback fields from the signed playback id", () => {
    expect(assetSnapshotPatch(ASSET)).toEqual({
      status: "Ready",
      playbackId: "playback-1",
      durationMs: 95_000,
      aspectRatio: "16:9",
      resolutionTier: "1080p",
      staticRenditionStatus: "Skipped",
    });
  });
});

describe("errorMessageFor", () => {
  it.each([
    ["invalid_input", "This video format isn't supported"],
    ["something_new", "Mux couldn't process this video"],
    [null, "Mux couldn't process this video"],
  ])("maps %s", (errorType, expected) => {
    expect(errorMessageFor(errorType)).toBe(expected);
  });

  it("classifies invalid input apart from provider failures", () => {
    expect(failureReasonFor("invalid_input")).toBe("invalid_input");
    expect(failureReasonFor(null)).toBe("provider");
  });
});

describe("generatedTranscriptTrack", () => {
  it("picks the generated text track only", () => {
    expect(generatedTranscriptTrack(ASSET)).toEqual(Option.some(GENERATED_TRACK));
    expect(generatedTranscriptTrack({ ...ASSET, tracks: ASSET.tracks.slice(0, 2) })).toEqual(
      Option.none(),
    );
  });
});

describe("durationBucket", () => {
  it.each([
    [0, "lt_30s"],
    [29_999, "lt_30s"],
    [30_000, "30s_2m"],
    [119_999, "30s_2m"],
    [120_000, "2m_10m"],
    [600_000, "10m_30m"],
    [1_799_999, "10m_30m"],
    [1_800_000, "gte_30m"],
  ])("buckets %i ms as %s", (durationMs, expected) => {
    expect(durationBucket(durationMs)).toBe(expected);
  });
});

describe("orientationFor", () => {
  it.each([
    ["16:9", "landscape"],
    ["9:16", "portrait"],
    ["1:1", "square"],
    ["2.39:1", "landscape"],
    [null, "landscape"],
    ["garbage", "landscape"],
  ])("reads %s as %s", (aspectRatio, expected) => {
    expect(orientationFor(aspectRatio)).toBe(expected);
  });
});
