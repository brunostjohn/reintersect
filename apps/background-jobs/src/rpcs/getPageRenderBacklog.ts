import { PrismaService } from "@reintersect/database";
import { RENDERED_PAGES_MAX } from "@reintersect/effect/imageVariants";
import { Array, Effect, Number, Schema } from "effect";
import {
  PAGE_RENDER_BACKFILL_SELECT,
  PAGE_RENDER_BACKFILL_WHERE,
  pendingPageIndexes,
} from "#jobs/backfillPageRenders";
import { makeRpc } from "#retoolRpc/make";
import { OPERATOR_NOTE_FIELDS } from "#rpcs/operatorNote";

export const GetPageRenderBacklogPayload = Schema.Struct(OPERATOR_NOTE_FIELDS);

export const GetPageRenderBacklog = makeRpc({
  name: "GetPageRenderBacklog",
  payload: GetPageRenderBacklogPayload.pipe(Schema.asSchema),
  run: Effect.fn("getPageRenderBacklog")(function* ({ note }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ note: note ?? "" });

    const candidates = yield* db.fileUpload.findMany({
      where: PAGE_RENDER_BACKFILL_WHERE,
      select: PAGE_RENDER_BACKFILL_SELECT,
    });
    const pending = Array.filter(
      Array.map(candidates, pendingPageIndexes),
      (pages) => pages.length > 0,
    );
    const backlog = {
      renderedPagesMax: RENDERED_PAGES_MAX,
      files: pending.length,
      pages: Number.sumAll(Array.map(pending, (pages) => pages.length)),
    };

    yield* Effect.annotateCurrentSpan({ files: backlog.files, pages: backlog.pages });

    return backlog;
  }),
});
