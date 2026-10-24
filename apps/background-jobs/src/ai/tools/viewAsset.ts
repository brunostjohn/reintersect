import type { EffectToolFn } from "@reintersect/effect/ai";
import type { AccessibleAsset } from "#assets/accessibleAsset";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { type AssetKind, AssetPartKindSchema } from "@reintersect/effect/types";
import { Array, Context, Effect, Either, HashMap, Option, Schema } from "effect";
import { assetLocationUrl } from "#ai/tools/assetLocationUrl";
import {
  type AssetDocument,
  type AssetPartSummary,
  loadAssetDocument,
  loadPartTexts,
} from "#ai/tools/assetParts";
import {
  EntityId,
  optionalArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { outlineView } from "#ai/tools/viewAssetOutline";
import { type AssetRangeRequest, hasRangeRequest, selectRange } from "#ai/tools/viewAssetRange";
import { rangeTextView } from "#ai/tools/viewAssetRangeText";
import { canDeliverNatively, wholeAssetView } from "#ai/tools/viewAssetWhole";
import {
  ASSET_ID_DESCRIPTION,
  AssetNotFoundError,
  loadAccessibleAsset,
} from "#assets/accessibleAsset";
import { AssetMediaCategory, assetMediaCategory, assetSourceOf } from "#assets/assetDocument";
import { utf8ByteLength } from "#assets/textCap";
import { type VideoAssetViewOptions, ViewAssetVideo, videoAssetView } from "./viewAssetVideo";

const WHOLE_FILE_TEXT_MAX_BYTES = 12 * 1024;

export interface AssetViewContextValue {
  readonly codingEnabled: boolean;
  readonly inputModalities: ReadonlyArray<string>;
}

export class AssetViewContext extends Context.Tag("@reintersect/background-jobs/AssetViewContext")<
  AssetViewContext,
  AssetViewContextValue
>() {}

const rangeNumber = (description: string) =>
  Schema.optional(
    Schema.Int.pipe(Schema.greaterThanOrEqualTo(1), Schema.annotations({ description })),
  );

export const ViewAsset = Tool.make("ViewAsset", {
  parameters: {
    assetId: EntityId.pipe(
      Schema.annotations({
        description: ASSET_ID_DESCRIPTION,
        jsonSchema: { type: "string", description: ASSET_ID_DESCRIPTION },
      }),
    ),
    page: rangeNumber(
      "First page to read, 1-based; on a presentation it counts slides, and on a sectioned document it is a section's position in the outline. Arguments that do not fit the file's kind are ignored. Leave every range argument out to open the whole file, or the outline of a long one.",
    ),
    pageEnd: rangeNumber(
      "Last page or slide to read, 1-based and inclusive. Defaults to the first one asked for.",
    ),
    sheet: optionalArgument(
      Schema.String,
      "Spreadsheet sheet to read, by its name or its 1-based position in the outline.",
    ),
    rowStart: rangeNumber(
      "First spreadsheet row to read, 1-based, where row 1 is usually the header. The header row is always included. Without sheet it reads the first sheet.",
    ),
    rowEnd: rangeNumber("Last spreadsheet row to read, 1-based and inclusive."),
    slide: rangeNumber("Presentation slide to read, 1-based. Add pageEnd for a run of slides."),
    section: optionalArgument(
      Schema.String,
      "Document section to read, by its heading text as the outline lists it.",
    ),
    fromSeconds: Schema.optional(
      Schema.NonNegativeInt.pipe(
        Schema.annotations({
          description:
            "Videos only: first second of the transcript section to read. Omit to start at 0:00.",
        }),
      ),
    ),
    toSeconds: Schema.optional(
      Schema.NonNegativeInt.pipe(
        Schema.annotations({
          description:
            "Videos only: last second of the transcript section to read. Omit to read to the end, up to the size cap.",
        }),
      ),
    ),
  },
  description:
    'Open one workspace attachment by asset ID. Images and short PDFs come back as native content when this model can read them, and text, Word, Excel and PowerPoint files come back as text. A long document first comes back as a summary and an outline of its pages, sheets, slides, or sections; call again with page and pageEnd, slide, sheet with rowStart and rowEnd, or section to read that part. Use it after seeing an asset tag such as <Image assetId="…" />, <Video assetId="…" />, <AssetRef assetId="…" /> or <FileDownload attachmentId="…">, a marker such as [image "…" asset:ID], or an attachments list, and the answer depends on the file\'s contents. FindInAsset locates a passage, RenderAssetPage shows one page as an image, and when coding tools are available DownloadAsset puts the file in the sandbox. Videos come back as a timestamped transcript plus a few still frames, never the video itself; pass fromSeconds/toSeconds to read part of a long transcript.',
  dependencies: [CurrentUser, PrismaService, S3Service, AssetViewContext],
  success: Schema.Struct({
    assetId: Schema.String,
    fileName: Schema.String,
    mediaCategory: AssetMediaCategory,
    fileSize: Schema.NonNegativeInt,
    delivery: Schema.Literal("native", "text", "outline", "unsupported").pipe(
      Schema.annotations({
        description:
          "native: the file follows as model content, visible only in the turn that opened it; a later turn must call ViewAsset again to see it. text: read the text field; for a video, still frames may follow as images in this turn only. outline: read the summary and outline, then ask for the parts you need. unsupported: read the note.",
      }),
    ),
    text: Schema.optional(Schema.String),
    summary: Schema.optional(Schema.String),
    shortSummary: Schema.optional(Schema.String),
    pageCount: Schema.optional(Schema.NonNegativeInt),
    outline: Schema.optional(
      Schema.Array(
        Schema.Struct({
          kind: AssetPartKindSchema,
          number: Schema.Int,
          label: Schema.String,
          chars: Schema.NonNegativeInt,
          figureHeavy: Schema.Boolean,
          ocr: Schema.Boolean,
        }),
      ),
    ),
    peek: Schema.optional(Schema.String),
    range: Schema.optional(
      Schema.Struct({
        kind: AssetPartKindSchema,
        from: Schema.Int,
        to: Schema.Int,
        label: Schema.optional(Schema.String),
        rows: Schema.optional(Schema.Struct({ from: Schema.Int, to: Schema.Int })),
      }),
    ),
    note: Schema.optional(Schema.String),
    video: Schema.optional(ViewAssetVideo),
    url: Schema.String.pipe(
      Schema.annotations({ description: "Link to where the attachment lives in Reintersect." }),
    ),
  }),
  failure: Schema.Union(AssetNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "View attachment")
  .annotate(InvocationStatus, {
    invoking: "Viewing an attachment",
    invoked: "Viewed an attachment",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface AssetViewOptions extends AssetViewContextValue, VideoAssetViewOptions {
  readonly document: AssetDocument;
  readonly kind: AssetKind;
  readonly request: AssetRangeRequest;
}

const rangeView = Effect.fn("ai.ViewAsset.range")(function* ({
  asset,
  codingEnabled,
  document,
  request,
}: AssetViewOptions) {
  return yield* Either.match(selectRange(document.parts, request), {
    onLeft: (note) => Effect.succeed({ delivery: "unsupported" as const, note }),
    onRight: (selection) =>
      withSafeToolFailure(
        loadPartTexts({
          fileUploadId: asset.id,
          indexes: Array.map(selection.parts, ({ index }) => index),
        }),
      ).pipe(Effect.map((texts) => rangeTextView({ codingEnabled, request, selection, texts }))),
  });
});

const fitsWhole = Effect.fn("ai.ViewAsset.fitsWhole")(function* (
  asset: AccessibleAsset,
  parts: ReadonlyArray<AssetPartSummary>,
) {
  const totalChars = Array.reduce(parts, 0, (total, part) => total + part.charCount);
  if (totalChars > WHOLE_FILE_TEXT_MAX_BYTES) return false;

  const texts = yield* withSafeToolFailure(
    loadPartTexts({ fileUploadId: asset.id, indexes: Array.map(parts, ({ index }) => index) }),
  );
  const totalBytes = HashMap.reduce(texts, 0, (total, text) => total + utf8ByteLength(text));

  return totalBytes <= WHOLE_FILE_TEXT_MAX_BYTES;
});

const assetView = Effect.fn("ai.ViewAsset.route")(function* (options: AssetViewOptions) {
  const { asset, document, inputModalities, kind } = options;
  if (kind === "video") return yield* videoAssetView(options);

  const whole = wholeAssetView({ ...options, kind, pageCount: document.pageCount });
  if (!Array.isNonEmptyReadonlyArray(document.parts)) return yield* whole;
  if (hasRangeRequest(options.request)) return yield* rangeView(options);
  if (canDeliverNatively({ asset, inputModalities, pageCount: document.pageCount })) {
    return yield* whole;
  }
  if (yield* fitsWhole(asset, document.parts)) return yield* whole;

  const first = Array.headNonEmpty(document.parts);
  const texts = yield* withSafeToolFailure(
    loadPartTexts({ fileUploadId: asset.id, indexes: [first.index] }),
  );

  return outlineView({
    document,
    peek: Option.getOrElse(HashMap.get(texts, first.index), () => ""),
  });
});

export const ViewAssetLive = Effect.fn("ai.ViewAssetLive")(function* ({
  assetId,
  fromSeconds,
  toSeconds,
  ...request
}: Tool.Parameters<typeof ViewAsset>): EffectToolFn<typeof ViewAsset> {
  const context = yield* AssetViewContext;

  const asset = yield* loadAccessibleAsset(assetId);
  const url = yield* withSafeToolFailure(assetLocationUrl(asset));
  const document = yield* withSafeToolFailure(loadAssetDocument(asset.id));
  const kind = assetMediaCategory(asset);
  const view = yield* assetView({
    ...context,
    asset,
    document,
    kind,
    request,
    fromSeconds,
    toSeconds,
  });

  yield* Effect.annotateCurrentSpan({
    "asset.delivery": view.delivery,
    "asset.media_category": kind,
    "asset.parts": document.parts.length,
    "asset.ranged": hasRangeRequest(request),
    "asset.source": assetSourceOf(asset) ?? "unknown",
  });

  return {
    assetId: asset.id,
    fileName: asset.fileName,
    mediaCategory: kind,
    fileSize: asset.fileSize,
    url,
    ...view,
  };
});
