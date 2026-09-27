import type { EnsurePageRenderOptions } from "#services/pageRenderTypes";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { loadAccessibleAsset } from "#assets/accessibleAsset";
import { PageRender } from "#services/pageRender";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { rangePageImages } from "./assetPageImages";

const figurePages = (kind: "Page" | "Slide") =>
  Array.from({ length: 3 }, (_, index) => ({
    kind,
    index,
    label: String(index + 1),
    text: "",
    figureHeavy: true,
  }));

const report = {
  id: "asset-report",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  pageCount: 3,
  parts: figurePages("Page"),
};

const deck = {
  id: "asset-deck",
  fileName: "roadmap.pptx",
  mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  renderedPageCount: 3,
  parts: figurePages("Slide"),
};

const fixture = () => {
  const rendered: Array<number> = [];
  const assets = accessibleAssetLayer({ files: [report, deck] });
  const pageRender = PageRender.make({
    ensurePageRender: ({ page }: EnsurePageRenderOptions) =>
      Effect.sync(() => {
        rendered.push(page);

        return { bytes: new Uint8Array([page]), mediaType: "image/jpeg", width: 1, height: 1 };
      }),
  } as never);

  return { layer: Layer.merge(assets.layer, Layer.succeed(PageRender, pageRender)), rendered };
};

describe("rangePageImages", () => {
  it.effect("renders the figure-heavy pages of a PDF in the range", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const asset = yield* loadAccessibleAsset(report.id);
      const result = yield* rangePageImages({ asset, from: 2, to: 3 });

      expect(result.images.map(({ page }) => page)).toStrictEqual([2, 3]);
      expect(test.rendered).toStrictEqual([1, 2]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns no images for a presentation even with rendered pages recorded", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const asset = yield* loadAccessibleAsset(deck.id);
      const result = yield* rangePageImages({ asset, from: 1, to: 3 });

      expect(result).toStrictEqual({ images: [], failed: [], more: false });
      expect(test.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
