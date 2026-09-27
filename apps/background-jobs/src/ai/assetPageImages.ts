import type { AccessibleAsset } from "#assets/accessibleAsset";
import { PrismaService } from "@reintersect/database";
import { hasRenderedPages } from "@reintersect/effect/imageVariants";
import { filePreviewKind } from "@reintersect/effect/types";
import { Array, Effect } from "effect";
import { PageRender } from "#services/pageRender";

export const PAGE_IMAGES_PER_CALL_MAX = 4;

interface RangePageImagesOptions {
  readonly asset: AccessibleAsset;
  readonly from: number;
  readonly to: number;
}

export const rangePageImages = Effect.fn("ai.assetPageImages.range")(function* ({
  asset,
  from,
  to,
}: RangePageImagesOptions) {
  const db = yield* PrismaService;
  const pageRender = yield* PageRender;

  if (!hasRenderedPages(filePreviewKind(asset))) return { images: [], failed: [], more: false };

  const figures = yield* db.fileUploadPart.findMany({
    where: {
      fileUploadId: asset.id,
      figureHeavy: true,
      kind: { in: ["Page", "Slide"] },
      index: { gte: from - 1, lte: to - 1 },
    },
    orderBy: { index: "asc" },
    take: PAGE_IMAGES_PER_CALL_MAX + 1,
    select: { index: true },
  });
  const rendered = yield* Effect.forEach(
    Array.take(figures, PAGE_IMAGES_PER_CALL_MAX),
    ({ index }) =>
      pageRender.ensurePageRender({ fileUploadId: asset.id, page: index }).pipe(
        Effect.tapError((error) =>
          Effect.logWarning("Could not render an attachment page for the model", {
            cause: error,
            fileUploadId: asset.id,
            page: index,
          }),
        ),
        Effect.mapBoth({
          onFailure: () => index + 1,
          onSuccess: ({ bytes, mediaType }) => ({ page: index + 1, bytes, mediaType }),
        }),
        Effect.either,
      ),
    { concurrency: 2 },
  );

  return {
    images: Array.getRights(rendered),
    failed: Array.getLefts(rendered),
    more: figures.length > PAGE_IMAGES_PER_CALL_MAX,
  };
});
