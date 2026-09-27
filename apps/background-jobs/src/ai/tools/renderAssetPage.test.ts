import type { EnsurePageRenderOptions } from "#services/pageRenderTypes";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import { renderAssetPageModelOutput } from "#ai/renderAssetPageModelOutput";
import { PageOutOfRangeError, PageRender, PageRenderUnsupportedError } from "#services/pageRender";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { AssetPageOutOfRangeError, RenderAssetPageLive } from "./renderAssetPage";
import { AssetViewContext } from "./viewAsset";

const report = {
  id: "asset-report",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  pageCount: 12,
};

const brief = {
  id: "asset-docx",
  fileName: "brief.docx",
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};

interface FixtureOptions {
  readonly inputModalities?: ReadonlyArray<string>;
  readonly outcome?: "rendered" | "outOfRange" | "unsupported";
}

const fixture = ({
  inputModalities = ["text", "image"],
  outcome = "rendered",
}: FixtureOptions = {}) => {
  const rendered: Array<number> = [];
  const assets = accessibleAssetLayer({
    files: [report, brief, { ...report, id: "asset-unknown", pageCount: null }],
  });
  const pageRender = PageRender.make({
    ensurePageRender: ({ fileUploadId, page }: EnsurePageRenderOptions) => {
      if (outcome === "outOfRange") {
        return Effect.fail(new PageOutOfRangeError({ fileUploadId, page, message: "outside" }));
      }
      if (outcome === "unsupported") {
        return Effect.fail(new PageRenderUnsupportedError({ fileUploadId, message: "no pages" }));
      }

      return Effect.sync(() => {
        rendered.push(page);

        return {
          bytes: new Uint8Array([page]),
          mediaType: "image/jpeg",
          width: 1536,
          height: 2048,
        } as const;
      });
    },
  } as never);

  return {
    layer: Layer.mergeAll(
      assets.layer,
      Layer.succeed(PageRender, pageRender),
      Layer.succeed(AssetViewContext, { codingEnabled: true, inputModalities }),
    ),
    rendered,
  };
};

describe("RenderAssetPage", () => {
  it.effect("renders a page of a PDF for a model that sees images", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* RenderAssetPageLive({ assetId: report.id, page: 2 });

      expect(result).toStrictEqual({
        fileName: "report.pdf",
        page: 2,
        pageCount: 12,
        delivery: "native",
      });
      expect(test.rendered).toStrictEqual([1]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails with the page count when the page is past the end", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(RenderAssetPageLive({ assetId: report.id, page: 13 }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new AssetPageOutOfRangeError({
            assetId: report.id,
            page: 13,
            pageCount: 12,
            message: "Page 13 is outside this file, which has 12 pages.",
          }),
        ),
      );
      expect(test.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails when the renderer finds the page outside a file of unknown length", () => {
    const test = fixture({ outcome: "outOfRange" });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(RenderAssetPageLive({ assetId: "asset-unknown", page: 40 }));

      expect(error._tag).toBe("AssetPageOutOfRangeError");
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports a file without renderable pages as unsupported", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* RenderAssetPageLive({ assetId: brief.id, page: 1 });

      expect(result).toMatchObject({
        delivery: "unsupported",
        note: "This file has no pages to render as images. Read its text with ViewAsset instead.",
      });
      expect(test.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("skips rendering for a model that cannot see images", () => {
    const test = fixture({ inputModalities: ["text"] });

    return Effect.gen(function* () {
      const result = yield* RenderAssetPageLive({ assetId: report.id, page: 1 });

      expect(result.delivery).toBe("unsupported");
      expect(test.rendered).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});

describe("renderAssetPageModelOutput", () => {
  const output = { fileName: "report.pdf", page: 2, pageCount: 12, delivery: "native" as const };

  it.effect("attaches the rendered page as an image part", () => {
    const test = fixture();

    return Effect.gen(function* () {
      const result = yield* renderAssetPageModelOutput({
        input: { assetId: report.id, page: 2 },
        inputModalities: ["text", "image"],
        output,
      });

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: JSON.stringify(output) },
          {
            type: "file",
            mediaType: "image/jpeg",
            filename: "report.pdf page 2.jpg",
            data: { type: "data", data: new Uint8Array([1]) },
          },
        ],
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("downgrades to a note when the render fails", () => {
    const test = fixture({ outcome: "unsupported" });

    return Effect.gen(function* () {
      const result = yield* renderAssetPageModelOutput({
        input: { assetId: report.id, page: 2 },
        inputModalities: ["text", "image"],
        output,
      });

      expect(result).toStrictEqual({
        type: "json",
        value: {
          ...output,
          delivery: "unsupported",
          note: "The page image could not be rendered. Read the page's text with ViewAsset instead.",
        },
      });
    }).pipe(Effect.provide(test.layer));
  });
});
