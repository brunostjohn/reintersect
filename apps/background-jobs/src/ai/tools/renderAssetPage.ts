import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { hasRenderedPages } from "@reintersect/effect/imageVariants";
import { CurrentUser } from "@reintersect/effect/services";
import { filePreviewKind } from "@reintersect/effect/types";
import { Effect, Match, Schema } from "effect";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { AssetViewContext } from "#ai/tools/viewAsset";
import {
  ASSET_ID_DESCRIPTION,
  AssetNotFoundError,
  loadAccessibleAsset,
} from "#assets/accessibleAsset";
import { PageRender } from "#services/pageRender";

export class AssetPageOutOfRangeError extends Schema.TaggedError<AssetPageOutOfRangeError>()(
  "AssetPageOutOfRangeError",
  {
    assetId: Schema.String,
    page: Schema.Int,
    pageCount: Schema.optional(Schema.Int),
    message: Schema.String,
  },
) {}

const NOT_RENDERABLE_NOTE =
  "This file has no pages to render as images. Read its text with ViewAsset instead.";

const NO_IMAGE_INPUT_NOTE =
  "This model cannot view images. Read the page's text with ViewAsset instead.";

export const RenderAssetPage = Tool.make("RenderAssetPage", {
  parameters: {
    assetId: Schema.propertySignature(EntityId).annotations({ description: ASSET_ID_DESCRIPTION }),
    page: Schema.propertySignature(Schema.Int.pipe(Schema.greaterThanOrEqualTo(1))).annotations({
      description: "The page or slide to show, 1-based, as the outline numbers it.",
    }),
  },
  description:
    "Show one page of a PDF or iWork attachment as an image, so you can read a figure, chart, table layout, or scan that its extracted text misses. The image is visible only in the turn that rendered it. Use ViewAsset for the page's text.",
  dependencies: [CurrentUser, PrismaService, PageRender, AssetViewContext],
  success: Schema.Struct({
    fileName: Schema.String,
    page: Schema.Int,
    pageCount: Schema.optional(Schema.Int),
    delivery: Schema.Literal("native", "unsupported").pipe(
      Schema.annotations({
        description: "native: the page image follows as model content. unsupported: read the note.",
      }),
    ),
    note: Schema.optional(Schema.String),
  }),
  failure: Schema.Union(AssetNotFoundError, AssetPageOutOfRangeError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Render attachment page")
  .annotate(InvocationStatus, {
    invoking: "Rendering an attachment page",
    invoked: "Rendered an attachment page",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface OutOfRangeOptions {
  readonly assetId: string;
  readonly page: number;
  readonly pageCount: number | null;
}

const outOfRange = ({ assetId, page, pageCount }: OutOfRangeOptions) =>
  new AssetPageOutOfRangeError({
    assetId,
    page,
    ...(pageCount !== null && { pageCount }),
    message:
      pageCount === null
        ? `Page ${page} is outside this file.`
        : `Page ${page} is outside this file, which has ${pageCount} pages.`,
  });

export const RenderAssetPageLive = Effect.fn("ai.RenderAssetPageLive")(function* ({
  assetId,
  page,
}: Tool.Parameters<typeof RenderAssetPage>): EffectToolFn<typeof RenderAssetPage> {
  const db = yield* PrismaService;
  const pageRender = yield* PageRender;
  const context = yield* AssetViewContext;

  const asset = yield* loadAccessibleAsset(assetId);
  const file = yield* withSafeToolFailure(
    db.fileUpload.findUnique({ where: { id: asset.id }, select: { pageCount: true } }),
  );
  const pageCount = file?.pageCount ?? null;
  const base = {
    fileName: asset.fileName,
    page,
    ...(pageCount !== null && { pageCount }),
  };
  const unsupported = (note: string) => ({ ...base, delivery: "unsupported" as const, note });

  yield* Effect.annotateCurrentSpan({ "asset.page": page });

  if (!hasRenderedPages(filePreviewKind(asset))) return unsupported(NOT_RENDERABLE_NOTE);
  if (pageCount !== null && page > pageCount) {
    return yield* outOfRange({ assetId: asset.id, page, pageCount });
  }
  if (!context.inputModalities.includes("image")) return unsupported(NO_IMAGE_INPUT_NOTE);

  const outcome = yield* pageRender
    .ensurePageRender({ fileUploadId: asset.id, page: page - 1 })
    .pipe(
      Effect.as("rendered" as const),
      Effect.catchTags({
        PageOutOfRangeError: () => Effect.succeed("outOfRange" as const),
        PageRenderUnsupportedError: () => Effect.succeed("unsupported" as const),
        PageRenderFileNotFoundError: () => Effect.succeed("missing" as const),
      }),
      withSafeToolFailure,
    );

  return yield* Match.value(outcome).pipe(
    Match.when("rendered", () => Effect.succeed({ ...base, delivery: "native" as const })),
    Match.when("outOfRange", () => Effect.fail(outOfRange({ assetId: asset.id, page, pageCount }))),
    Match.when("unsupported", () => Effect.succeed(unsupported(NOT_RENDERABLE_NOTE))),
    Match.when("missing", () =>
      loadAccessibleAsset(asset.id).pipe(Effect.as(unsupported(NOT_RENDERABLE_NOTE))),
    ),
    Match.exhaustive,
  );
});
