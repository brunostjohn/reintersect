import type { PlannedVariant } from "@reintersect/effect/imageVariants";
import type {
  EncodePageVariantOptions,
  EnsurePageRenderOptions,
  PageRenderFile,
} from "./pageRenderTypes";
import { PrismaService } from "@reintersect/database";
import {
  attachmentPageVariantKey,
  hasRenderedPages,
  PAGE_RENDER_MAX_WIDTH,
  planPageVariants,
  VARIANT_CACHE_CONTROL,
} from "@reintersect/effect/imageVariants";
import { ImageTransform, S3Service } from "@reintersect/effect/services";
import { type FilePreviewKind, filePreviewKind } from "@reintersect/effect/types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/limits";
import { renderPdfPages } from "#assets/pdfRender";
import { readUploadBytes } from "#assets/readUploadBytes";
import { readIworkPreviewPdf } from "#jobs/transformImage/iworkSource";

const PAGE_IMAGE_MEDIA_TYPE = "image/jpeg";

export class PageRenderFileNotFoundError extends Schema.TaggedError<PageRenderFileNotFoundError>()(
  "PageRenderFileNotFoundError",
  { fileUploadId: Schema.String, message: Schema.String },
) {}

export class PageRenderUnsupportedError extends Schema.TaggedError<PageRenderUnsupportedError>()(
  "PageRenderUnsupportedError",
  { fileUploadId: Schema.String, message: Schema.String },
) {}

export class PageOutOfRangeError extends Schema.TaggedError<PageOutOfRangeError>()(
  "PageOutOfRangeError",
  { fileUploadId: Schema.String, page: Schema.Number, message: Schema.String },
) {}

export class PageRender extends Effect.Service<PageRender>()(
  "@reintersect/background-jobs/PageRender",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Service;
      const imageTransform = yield* ImageTransform;

      const loadFile = Effect.fn("PageRender.loadFile")(function* (fileUploadId: string) {
        const file = yield* db.fileUpload.findUnique({
          where: { id: fileUploadId, status: "Uploaded" },
          select: {
            bucket: true,
            fileName: true,
            fileSize: true,
            id: true,
            member: { select: { organizationId: true } },
            mimeType: true,
            objectUrl: true,
            pageCount: true,
          },
        });

        return yield* Option.match(Option.fromNullable(file), {
          onNone: () =>
            Effect.fail(
              new PageRenderFileNotFoundError({
                fileUploadId,
                message: "The file does not exist or has not finished uploading.",
              }),
            ),
          onSome: Effect.succeed,
        });
      });

      const variantKey = (file: PageRenderFile, page: number, planned: PlannedVariant) =>
        attachmentPageVariantKey({
          orgId: file.member.organizationId,
          fileUploadId: file.id,
          page,
          width: planned.width,
          format: planned.format,
        });

      const unsupported = (file: PageRenderFile) =>
        new PageRenderUnsupportedError({
          fileUploadId: file.id,
          message: "This file has no renderable pages.",
        });

      const tooLarge = (file: PageRenderFile) =>
        new PageRenderUnsupportedError({
          fileUploadId: file.id,
          message: "This file is too large to render its pages.",
        });

      const outOfRange = (file: PageRenderFile, page: number) =>
        new PageOutOfRangeError({
          fileUploadId: file.id,
          page,
          message: "The requested page is outside the document.",
        });

      const readPdf = Effect.fn("PageRender.readPdf")(function* (
        file: PageRenderFile,
        kind: FilePreviewKind,
      ) {
        const bytes = yield* readUploadBytes(file).pipe(Effect.provideService(S3Service, s3));
        const pdf = yield* Effect.if(kind === "iwork", {
          onTrue: () => readIworkPreviewPdf(bytes),
          onFalse: () => Effect.succeed(Option.some(bytes)),
        });

        return yield* Option.match(pdf, {
          onNone: () => Effect.fail(unsupported(file)),
          onSome: Effect.succeed,
        });
      });

      const readCached = (key: string) =>
        s3.readFile({ bucket: "aphrodite", key }).pipe(
          Effect.map(Option.some),
          Effect.catchIf(
            ({ cause }) => cause._tag === "MissingObjectCause",
            () => Effect.succeed(Option.none<Uint8Array>()),
          ),
        );

      const describeCached = Effect.fn("PageRender.describeCached")(function* (bytes: Uint8Array) {
        const probe = yield* imageTransform.probe(bytes);

        return {
          bytes,
          mediaType: PAGE_IMAGE_MEDIA_TYPE,
          width: probe.width,
          height: probe.height,
        } as const;
      });

      const encodeVariant = Effect.fn("PageRender.encodeVariant")(function* ({
        file,
        page,
        planned,
        source,
      }: EncodePageVariantOptions) {
        const encoded = yield* imageTransform.renderVariant({
          animated: planned.animated,
          fit: planned.fit,
          format: planned.format,
          source,
          width: planned.width,
        });

        yield* s3.uploadFile({
          bucket: "aphrodite",
          cacheControl: VARIANT_CACHE_CONTROL,
          contentLength: encoded.byteLength,
          contentType: encoded.contentType,
          file: encoded.data,
          key: variantKey(file, page, planned),
        });

        return encoded;
      });

      const renderAndStore = Effect.fn("PageRender.renderAndStore")(function* (
        file: PageRenderFile,
        kind: FilePreviewKind,
        page: number,
      ) {
        const pdf = yield* readPdf(file, kind);
        const rendered = yield* renderPdfPages({
          bytes: pdf,
          pages: [page],
          maxWidth: PAGE_RENDER_MAX_WIDTH,
        });
        const { png } = yield* Option.match(Array.head(rendered), {
          onNone: () => Effect.fail(outOfRange(file, page)),
          onSome: Effect.succeed,
        });
        const [thumbnail, full] = planPageVariants();

        yield* encodeVariant({ file, page, planned: thumbnail, source: png }).pipe(
          Effect.when(() => page > 0),
        );
        const encoded = yield* encodeVariant({ file, page, planned: full, source: png });

        return {
          bytes: encoded.data,
          mediaType: PAGE_IMAGE_MEDIA_TYPE,
          width: encoded.width,
          height: encoded.height,
        } as const;
      });

      const extendRenderedPageCount = (fileUploadId: string, page: number) =>
        db.fileUpload
          .updateMany({
            where: { id: fileUploadId, renderedPageCount: page },
            data: { renderedPageCount: page + 1 },
          })
          .pipe(
            logAndIgnoreFailure({
              label: "Could not extend the rendered page count",
              context: { fileId: fileUploadId, page },
            }),
          );

      const ensurePageRender = Effect.fn("PageRender.ensurePageRender")(function* ({
        fileUploadId,
        page,
      }: EnsurePageRenderOptions) {
        yield* Effect.annotateCurrentSpan({ fileUploadId, page });

        const file = yield* loadFile(fileUploadId);
        const kind = filePreviewKind(file);

        if (!hasRenderedPages(kind)) return yield* unsupported(file);
        if (file.fileSize > DERIVATION_MAX_BYTES) return yield* tooLarge(file);
        if (
          !Number.isInteger(page) ||
          page < 0 ||
          (file.pageCount !== null && page >= file.pageCount)
        )
          return yield* outOfRange(file, page);

        const [, full] = planPageVariants();
        const cached = yield* readCached(variantKey(file, page, full));
        const image = yield* Option.match(cached, {
          onNone: () => renderAndStore(file, kind, page),
          onSome: describeCached,
        });

        yield* extendRenderedPageCount(file.id, page);

        return image;
      });

      return { ensurePageRender };
    }),
  },
) {}

export const PageRenderLive = PageRender.Default;
