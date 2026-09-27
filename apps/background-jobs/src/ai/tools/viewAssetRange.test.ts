import type { AssetPartSummary } from "#ai/tools/assetParts";
import { describe, expect, it } from "@effect/vitest";
import { Either, HashMap } from "effect";
import { selectRange } from "#ai/tools/viewAssetRange";
import { rangeTextView } from "#ai/tools/viewAssetRangeText";

const segment = (index: number, label: string): AssetPartSummary => ({
  kind: "Segment",
  index,
  label,
  charCount: 20,
  figureHeavy: false,
  ocr: false,
  meta: { startMs: index * 60_000, endMs: index * 60_000 + 59_000 },
});

const SEGMENTS = [segment(0, "0:00"), segment(1, "1:00"), segment(2, "2:00")];

describe("transcript segment ranges", () => {
  it("selects segments by position and marks them as moments", () => {
    const request = { page: 2, pageEnd: 3 };
    const selection = Either.getOrThrow(selectRange(SEGMENTS, request));
    const view = rangeTextView({
      codingEnabled: false,
      request,
      selection,
      texts: HashMap.make([1, "[1:00] Billing."], [2, "[2:00] Wrap up."]),
    });

    expect(view).toStrictEqual({
      delivery: "text",
      text: "[moment 1:00]\n[1:00] Billing.\n\n[moment 2:00]\n[2:00] Wrap up.",
      range: { kind: "segment", from: 2, to: 3, label: "1:00" },
    });
  });

  it("names segments when a request asks for another dimension", () => {
    expect(selectRange(SEGMENTS, { sheet: "Budget" })).toStrictEqual(
      Either.left(
        "This file has transcript segments, not sheets; pass page and pageEnd for their positions.",
      ),
    );
  });
});
