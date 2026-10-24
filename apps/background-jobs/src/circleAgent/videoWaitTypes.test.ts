import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { videoAssetMarker, videoReadyAbout } from "./videoWaitTypes";

describe("videoReadyAbout", () => {
  it("names the video by its title and asset id", () => {
    expect(videoReadyAbout({ title: Option.some("Launch demo.mp4"), assetId: "file-1" })).toBe(
      'The video "Launch demo.mp4" (asset id file-1) that you were waiting for has finished processing. Look at it now with ViewAsset and answer the original question.',
    );
  });

  it("calls it the video when it has no title", () => {
    expect(videoReadyAbout({ title: Option.none(), assetId: "file-2" })).toBe(
      "The video (asset id file-2) that you were waiting for has finished processing. Look at it now with ViewAsset and answer the original question.",
    );
  });

  it("tells two videos in one thread apart", () => {
    const first = videoReadyAbout({ title: Option.some("Clip.mp4"), assetId: "file-1" });
    const second = videoReadyAbout({ title: Option.some("Clip.mp4"), assetId: "file-2" });

    expect(first).not.toBe(second);
    expect(first).toContain(videoAssetMarker("file-1"));
    expect(second).toContain(videoAssetMarker("file-2"));
  });

  it("never uses an em dash", () => {
    expect(videoReadyAbout({ title: Option.some("A"), assetId: "file-1" })).not.toContain("—");
    expect(videoReadyAbout({ title: Option.none(), assetId: "file-1" })).not.toContain("—");
  });
});
