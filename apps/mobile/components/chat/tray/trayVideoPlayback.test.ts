/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  isPendingPlayback,
  muxStoryboardUri,
  muxStreamUri,
  playbackRefetchInterval,
} from "./trayVideoPlayback";

jest.mock("@reintersect/effect/schema", () => ({
  Cuid2Schema: require("effect").Schema.String,
}));
jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@/lib/effect/client", () => ({ ReintersectClientRuntime: {} }));

describe("muxStreamUri", () => {
  it("builds the signed HLS stream the full player uses", () => {
    expect(muxStreamUri({ playbackId: "abc 1", token: "t/k" })).toBe(
      "https://stream.mux.com/abc%201.m3u8?token=t%2Fk",
    );
  });

  it("has no stream until both the playback id and the token exist", () => {
    expect(muxStreamUri({ playbackId: "abc", token: null })).toBeNull();
    expect(muxStreamUri({ playbackId: undefined, token: "token" })).toBeNull();
  });
});

describe("muxStoryboardUri", () => {
  it("signs the storyboard with its own token", () => {
    expect(muxStoryboardUri({ playbackId: "abc", token: "s" })).toBe(
      "https://image.mux.com/abc/storyboard.vtt?token=s",
    );
    expect(muxStoryboardUri({ playbackId: "abc", token: undefined })).toBeNull();
  });
});

describe("playbackRefetchInterval", () => {
  const NOW = 1_000_000;

  it("refreshes the token a minute before it expires, like the full player", () => {
    expect(playbackRefetchInterval({ status: "Ready", expiresAt: NOW + 600_000 }, NOW)).toBe(
      540_000,
    );
    expect(playbackRefetchInterval({ status: "Ready", expiresAt: NOW + 30_000 }, NOW)).toBe(5000);
  });

  it("polls while the video prepares and stops for gone, errored or unsigned videos", () => {
    expect(playbackRefetchInterval(undefined, NOW)).toBe(5000);
    expect(playbackRefetchInterval({ status: "Preparing", expiresAt: null }, NOW)).toBe(5000);
    expect(playbackRefetchInterval(null, NOW)).toBe(false);
    expect(playbackRefetchInterval({ status: "Errored", expiresAt: null }, NOW)).toBe(false);
    expect(playbackRefetchInterval({ status: "Ready", expiresAt: null }, NOW)).toBe(false);
  });
});

describe("isPendingPlayback", () => {
  it("keeps polling while the video uploads or prepares", () => {
    expect(isPendingPlayback(undefined)).toBe(true);
    expect(isPendingPlayback("Uploading")).toBe(true);
    expect(isPendingPlayback("Preparing")).toBe(true);
    expect(isPendingPlayback("Ready")).toBe(false);
    expect(isPendingPlayback("Errored")).toBe(false);
  });
});
