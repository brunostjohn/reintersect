import type { Hit } from "meilisearch";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { toAssetPart } from "./assetPartHits";

const segmentHit: Hit = {
  id: "video-1_4",
  fileUploadId: "video-1",
  kind: "segment",
  number: 5,
  label: "4:02",
  startMs: 242_500,
  endMs: 301_000,
  fileName: "standup.mp4",
  mimeType: "video/mp4",
  source: "post",
  postId: "post-1",
};

describe("toAssetPart", () => {
  it("carries a segment's start time into the part", () => {
    const result = Option.getOrThrow(toAssetPart(segmentHit, undefined));

    expect(result.assetKind).toBe("video");
    expect(result.part).toEqual({ kind: "segment", number: 5, label: "4:02", startMs: 242_500 });
  });

  it("leaves the start time out when the hit has none", () => {
    const { startMs: _startMs, endMs: _endMs, ...pageHit } = segmentHit;
    const result = Option.getOrThrow(
      toAssetPart({ ...pageHit, kind: "page", label: "Page 5" }, undefined),
    );

    expect(result.part).toEqual({ kind: "page", number: 5, label: "Page 5" });
  });
});
