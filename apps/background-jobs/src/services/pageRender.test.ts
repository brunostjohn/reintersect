import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ImageTransform, S3Service } from "@reintersect/effect/services";
import { Effect, Exit, Layer } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/limits";
import { PageRender, PageRenderUnsupportedError } from "./pageRender";

const report = {
  bucket: "aphrodite",
  fileName: "report.pdf",
  fileSize: 3,
  id: "file-report",
  member: { organizationId: "org-1" },
  mimeType: "application/pdf",
  objectUrl: "org-1/report.pdf",
  pageCount: 300,
};

const fixture = (file: typeof report) => {
  const reads: Array<string> = [];
  const layer = PageRender.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(PrismaService, {
          fileUpload: {
            findUnique: () => Effect.succeed(file),
            updateMany: () => Effect.succeed({ count: 1 }),
          },
        } as never),
        Layer.succeed(S3Service, {
          readFile: ({ key }: { readonly key: string }) =>
            Effect.sync(() => {
              reads.push(key);

              return new Uint8Array([1, 2, 3]);
            }),
        } as never),
        Layer.succeed(ImageTransform, {
          probe: () => Effect.succeed({ width: 1536, height: 2048 }),
        } as never),
      ),
    ),
  );

  return { layer, reads };
};

describe("PageRender", () => {
  it.effect("refuses a file above the derivation ceiling before reading anything", () => {
    const test = fixture({ ...report, fileSize: DERIVATION_MAX_BYTES + 1 });

    return Effect.gen(function* () {
      const pageRender = yield* PageRender;

      const exit = yield* Effect.exit(
        pageRender.ensurePageRender({ fileUploadId: report.id, page: 199 }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new PageRenderUnsupportedError({
            fileUploadId: report.id,
            message: "This file is too large to render its pages.",
          }),
        ),
      );
      expect(test.reads).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("serves a cached page of a file within the ceiling", () => {
    const test = fixture({ ...report, fileSize: DERIVATION_MAX_BYTES });

    return Effect.gen(function* () {
      const pageRender = yield* PageRender;

      const image = yield* pageRender.ensurePageRender({ fileUploadId: report.id, page: 1 });

      expect(image).toMatchObject({ mediaType: "image/jpeg", width: 1536, height: 2048 });
      expect(test.reads).toHaveLength(1);
    }).pipe(Effect.provide(test.layer));
  });
});
