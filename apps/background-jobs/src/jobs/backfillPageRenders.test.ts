import type { FileTransformStatus } from "@reintersect/database";
import type { PageRenderBackfillCursor } from "#services/pageRenderBackfillScheduling";
import type { EnsurePageRenderOptions } from "#services/pageRenderTypes";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { RENDERED_PAGES_MAX } from "@reintersect/effect/imageVariants";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { PageOutOfRangeError, PageRender, PageRenderUnsupportedError } from "#services/pageRender";
import { PageRenderBackfillScheduler } from "#services/pageRenderBackfillScheduling";
import { BackfillPageRenders, pendingPageIndexes } from "./backfillPageRenders";

const OLDEST = new Date("2000-01-01T00:00:00.000Z");

interface BackfillRow {
  readonly createdAt: Date;
  readonly fileName: string;
  readonly id: string;
  readonly mimeType: string;
  readonly pageCount: number | null;
  readonly renderedPageCount: number;
}

interface SeedFileOptions {
  readonly fileName?: string;
  readonly fileSize?: number;
  readonly mimeType?: string;
  readonly pageCount?: number;
  readonly renderedPageCount?: number;
  readonly transformStatus?: FileTransformStatus;
}

const pdfRow = (id: string, pageCount: number, renderedPageCount: number): BackfillRow => ({
  createdAt: OLDEST,
  fileName: `${id}.pdf`,
  id,
  mimeType: "application/pdf",
  pageCount,
  renderedPageCount,
});

const makeBackfill = (rows: ReadonlyArray<BackfillRow>) =>
  Effect.gen(function* () {
    const rendered = yield* Ref.make<ReadonlyArray<EnsurePageRenderOptions>>([]);
    const continuations = yield* Ref.make<ReadonlyArray<PageRenderBackfillCursor>>([]);

    const findMany = vi.fn((_args: object) => Effect.succeed(rows));
    const pageRender = PageRender.make({
      ensurePageRender: (options: EnsurePageRenderOptions) =>
        Effect.gen(function* () {
          if (options.fileUploadId === "unsupported") {
            return yield* new PageRenderUnsupportedError({
              fileUploadId: options.fileUploadId,
              message: "too large",
            });
          }
          if (options.fileUploadId === "broken" && options.page === 2) {
            return yield* new PageOutOfRangeError({
              fileUploadId: options.fileUploadId,
              page: options.page,
              message: "outside",
            });
          }

          yield* Ref.update(rendered, (current) => [...current, options]);

          return {
            bytes: new Uint8Array([options.page]),
            mediaType: "image/jpeg",
            width: 1536,
            height: 2048,
          } as const;
        }),
    } as never);
    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, { fileUpload: { findMany } } as never),
      Layer.succeed(PageRender, pageRender),
      Layer.succeed(PageRenderBackfillScheduler, {
        scheduleNextBatch: (after) => Ref.update(continuations, (current) => [...current, after]),
      }),
    );

    return {
      continuations: Ref.get(continuations),
      findMany,
      layer,
      rendered: Ref.get(rendered),
    };
  });

describe("pendingPageIndexes", () => {
  it("lists the unrendered pages up to the eager render cap for paged kinds only", () => {
    expect(pendingPageIndexes(pdfRow("short", 5, 1))).toEqual([1, 2, 3, 4]);
    expect(pendingPageIndexes(pdfRow("long", 40, 3))).toEqual(
      Array.range(3, RENDERED_PAGES_MAX - 1),
    );
    expect(pendingPageIndexes(pdfRow("done", 4, 4))).toEqual([]);
    expect(
      pendingPageIndexes({
        fileName: "Plan.pages",
        mimeType: "",
        pageCount: 3,
        renderedPageCount: 0,
      }),
    ).toEqual([0, 1, 2]);
    expect(
      pendingPageIndexes({
        fileName: "brief.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        pageCount: 6,
        renderedPageCount: 0,
      }),
    ).toEqual([]);
  });
});

describe("BackfillPageRenders", () => {
  it.effect("renders each file's missing pages in order and stops after a partial batch", () =>
    Effect.gen(function* () {
      const backfill = yield* makeBackfill([
        pdfRow("short", 4, 1),
        pdfRow("done", 3, 3),
        pdfRow("long", 30, 10),
      ]);

      yield* BackfillPageRenders.run({}, Option.none()).pipe(Effect.provide(backfill.layer));

      const rendered = yield* backfill.rendered;

      expect(Array.filter(rendered, ({ fileUploadId }) => fileUploadId === "short")).toEqual([
        { fileUploadId: "short", page: 1 },
        { fileUploadId: "short", page: 2 },
        { fileUploadId: "short", page: 3 },
      ]);
      expect(Array.filter(rendered, ({ fileUploadId }) => fileUploadId === "long")).toEqual([
        { fileUploadId: "long", page: 10 },
        { fileUploadId: "long", page: 11 },
      ]);
      expect(rendered).toHaveLength(5);
      expect(yield* backfill.continuations).toEqual([]);
      expect(backfill.findMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          status: "Uploaded",
          transformStatus: "Completed",
          pageCount: { gt: 1 },
          renderedPageCount: { lt: RENDERED_PAGES_MAX },
        }),
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: expect.objectContaining({ id: true, pageCount: true, renderedPageCount: true }),
        take: 100,
      });
    }),
  );

  it.effect("logs unsupported and failed files and keeps rendering the rest", () =>
    Effect.gen(function* () {
      const backfill = yield* makeBackfill([
        pdfRow("unsupported", 3, 1),
        pdfRow("broken", 5, 1),
        pdfRow("healthy", 3, 1),
      ]);

      yield* BackfillPageRenders.run({}, Option.none()).pipe(Effect.provide(backfill.layer));

      const rendered = yield* backfill.rendered;

      expect(Array.filter(rendered, ({ fileUploadId }) => fileUploadId === "broken")).toEqual([
        { fileUploadId: "broken", page: 1 },
      ]);
      expect(Array.filter(rendered, ({ fileUploadId }) => fileUploadId === "healthy")).toEqual([
        { fileUploadId: "healthy", page: 1 },
        { fileUploadId: "healthy", page: 2 },
      ]);
      expect(Array.filter(rendered, ({ fileUploadId }) => fileUploadId === "unsupported")).toEqual(
        [],
      );
    }),
  );

  it.effect("continues after the last row of a full batch with a keyset cursor", () =>
    Effect.gen(function* () {
      const rows = Array.makeBy(100, (index) => ({
        ...pdfRow(`file-${index}`, 2, 2),
        createdAt: new Date(OLDEST.getTime() + index),
      }));
      const after = { createdAt: OLDEST, id: "file-previous" };
      const backfill = yield* makeBackfill(rows);

      yield* BackfillPageRenders.run({ after }, Option.none()).pipe(Effect.provide(backfill.layer));

      expect(yield* backfill.rendered).toEqual([]);
      expect(yield* backfill.continuations).toEqual([
        { createdAt: new Date(OLDEST.getTime() + 99), id: "file-99" },
      ]);
      expect(backfill.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: [
              {
                OR: [
                  { createdAt: { gt: OLDEST } },
                  { createdAt: OLDEST, id: { gt: "file-previous" } },
                ],
              },
            ],
          }),
        }),
      );
    }),
  );

  it.effect("selects only completed paged uploads with unrendered pages from the database", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const rendered = yield* Ref.make<ReadonlyArray<string>>([]);

      const pageRender = PageRender.make({
        ensurePageRender: ({ fileUploadId, page }: EnsurePageRenderOptions) =>
          Ref.update(rendered, (current) => [...current, `${fileUploadId}:${page}`]).pipe(
            Effect.as({
              bytes: new Uint8Array([page]),
              mediaType: "image/jpeg",
              width: 1536,
              height: 2048,
            } as const),
          ),
      } as never);
      const layer = Layer.mergeAll(
        Layer.succeed(PageRender, pageRender),
        Layer.succeed(PageRenderBackfillScheduler, { scheduleNextBatch: () => Effect.void }),
      );

      const seedFile = (data: SeedFileOptions) =>
        db.fileUpload
          .create({
            data: {
              bucket: "aphrodite",
              createdAt: OLDEST,
              fileName: "upload.pdf",
              fileSize: 10,
              memberId: BRUNO_MEMBER_ID,
              mimeType: "application/pdf",
              objectUrl: `uploads/${createId()}`,
              pageCount: 3,
              renderedPageCount: 1,
              status: "Uploaded",
              transformStatus: "Completed",
              ...data,
            },
            select: { id: true },
          })
          .pipe(Effect.map(({ id }) => id));

      const pdf = yield* seedFile({});
      const iwork = yield* seedFile({ fileName: "Plan.pages", mimeType: "" });
      const pending = yield* seedFile({ transformStatus: "Pending" });
      const complete = yield* seedFile({ renderedPageCount: 3 });
      const single = yield* seedFile({ pageCount: 1 });
      const tooLarge = yield* seedFile({ fileSize: 60 * 1024 * 1024 });
      const document = yield* seedFile({
        fileName: "brief.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });

      yield* BackfillPageRenders.run({}, Option.none()).pipe(Effect.provide(layer));

      const renders = yield* Ref.get(rendered);

      expect(renders).toEqual(
        expect.arrayContaining([`${pdf}:1`, `${pdf}:2`, `${iwork}:1`, `${iwork}:2`]),
      );
      expect(
        Array.filter(renders, (render) =>
          Array.some([pending, complete, single, tooLarge, document], (id) =>
            render.startsWith(`${id}:`),
          ),
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
