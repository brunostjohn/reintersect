import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { PAGE_RENDER_BACKFILL_WHERE, pendingPageIndexes } from "#jobs/backfillPageRenders";
import { PageRender } from "#services/pageRender";
import { defineBackfill } from "./definition";
import { discoverPageRenders, workspaceFilter } from "./mediaDiscovery";
import { BackfillItemFailed } from "./types";

const processPageRenders = Effect.fn("backfills.pageRenders.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;
  const renderer = yield* PageRender;

  const file = yield* db.fileUpload
    .findFirst({
      where: {
        ...PAGE_RENDER_BACKFILL_WHERE,
        id: request.target.id,
        createdAt: { lte: request.cutoff },
        member: { organizationId: workspaceFilter(request.scope) },
      },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        pageCount: true,
        renderedPageCount: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(file))
    return { status: "skipped", reason: "missing_or_no_longer_eligible" } as const;

  const pages = pendingPageIndexes(file.value);

  if (pages.length === 0) return { status: "skipped", reason: "already_rendered" } as const;

  yield* Effect.forEach(
    pages,
    (page) => renderer.ensurePageRender({ fileUploadId: file.value.id, page }),
    {
      discard: true,
    },
  );
  const completed = yield* db.fileUpload
    .findUnique({
      where: { id: file.value.id },
      select: { renderedPageCount: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(completed)) return { status: "skipped", reason: "deleted" } as const;
  if (completed.value.renderedPageCount < file.value.renderedPageCount + pages.length) {
    return yield* new BackfillItemFailed({ code: "page_render_completion_not_persisted" });
  }

  return { status: "succeeded", metrics: { pages: pages.length } } as const;
});

export const PageRenderBackfill = defineBackfill({
  id: "page-renders",
  title: "Attachment page renders",
  description: "Render missing preview pages for uploaded documents.",
  completion: "Required missing page renders are persisted.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverPageRenders,
  process: (request) =>
    processPageRenders(request).pipe(
      Effect.catchTags({
        PageRenderFileNotFoundError: () =>
          Effect.succeed({ status: "skipped", reason: "deleted" } as const),
        PageRenderUnsupportedError: () =>
          Effect.succeed({ status: "skipped", reason: "unsupported" } as const),
        PageOutOfRangeError: () =>
          Effect.succeed({ status: "skipped", reason: "page_no_longer_present" } as const),
      }),
    ),
});
