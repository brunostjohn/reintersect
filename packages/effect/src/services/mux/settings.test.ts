import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import { MuxError } from "./errors";
import { isRetryableMuxError, MUX_PLAYBACK_TOKEN_TTL, newAssetSettings } from "./settings";

describe("newAssetSettings", () => {
  it("requests signed basic-quality assets with generated subtitles and a highest rendition", () => {
    expect(newAssetSettings({ passthrough: "upload-1", title: "Demo.mov" })).toEqual({
      playback_policies: ["signed"],
      video_quality: "basic",
      max_resolution_tier: "1080p",
      normalize_audio: true,
      static_renditions: [{ resolution: "highest" }],
      inputs: [{ generated_subtitles: [{ language_code: "auto", name: "Auto" }] }],
      passthrough: "upload-1",
      meta: { title: "Demo.mov" },
    });
  });
});

describe("isRetryableMuxError", () => {
  it("retries only retryable Mux errors", () => {
    const error = (retryable: boolean) =>
      new MuxError({ operation: "retrieveAsset", reason: "Upstream", retryable, message: "x" });

    expect(isRetryableMuxError(error(true))).toBe(true);
    expect(isRetryableMuxError(error(false))).toBe(false);
    expect(isRetryableMuxError(new Error("boom"))).toBe(false);
  });
});

describe("MUX_PLAYBACK_TOKEN_TTL", () => {
  it("lasts twelve hours", () => {
    expect(Duration.toHours(MUX_PLAYBACK_TOKEN_TTL)).toBe(12);
  });
});
