import type { FileTransformRecord, KeyedVariant, TransformImageCapabilities } from "./types";
import {
  attachmentPageVariantKey,
  PAGE_RENDER_MAX_WIDTH,
  planPageVariants,
  RENDERED_PAGES_MAX,
} from "@reintersect/effect/imageVariants";
import { Array, Effect } from "effect";
import { renderPdfPages } from "#assets/pdfRender";
import { renderVariantLadder } from "./variants";

export const laterPageIndexes = (pageCount: number) =>
  Array.filter(Array.range(1, RENDERED_PAGES_MAX - 1), (page) => page < pageCount);

interface PageVariantsOptions {
  readonly file: FileTransformRecord;
  readonly page: number;
}

export const pageVariants = ({ file, page }: PageVariantsOptions) =>
  Array.map(
    planPageVariants(),
    (planned): KeyedVariant => ({
      planned,
      key: attachmentPageVariantKey({
        orgId: file.member.organizationId,
        fileUploadId: file.id,
        page,
        width: planned.width,
        format: planned.format,
      }),
    }),
  );

interface RenderLaterPagesOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly file: FileTransformRecord;
  readonly pageCount: number;
  readonly pdf: Uint8Array;
}

export const renderLaterPages = Effect.fn("TransformImageJob.renderLaterPages")(function* ({
  capabilities,
  file,
  pageCount,
  pdf,
}: RenderLaterPagesOptions) {
  const pages = laterPageIndexes(pageCount);

  if (pages.length === 0) return 1;

  const rendered = yield* renderPdfPages({
    bytes: pdf,
    pages,
    maxWidth: PAGE_RENDER_MAX_WIDTH,
  }).pipe(
    Effect.catchTag("PdfRenderError", ({ message }) =>
      Effect.logInfo("Could not render the later PDF pages", {
        message,
        operation: "transform-image",
      }).pipe(Effect.as([])),
    ),
  );

  const uploaded = yield* Effect.forEach(
    rendered,
    ({ page, png }) =>
      renderVariantLadder({
        bucket: "aphrodite",
        capabilities,
        source: png,
        variants: pageVariants({ file, page }),
      }).pipe(
        Effect.as([page]),
        Effect.catchTag("ImageTransformError", ({ cause }) =>
          Effect.logInfo("Could not encode a rendered PDF page", {
            cause: cause._tag,
            operation: "transform-image",
            page,
          }).pipe(Effect.as([])),
        ),
      ),
    { concurrency: 1 },
  );

  const done = Array.flatten(uploaded);
  const contiguous = Array.takeWhile(pages, (page) => Array.contains(done, page));

  yield* Effect.annotateCurrentSpan({ renderedPages: contiguous.length + 1 });

  return contiguous.length + 1;
});
