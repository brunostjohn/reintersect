import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  getAgentConversationPermalink,
  getConversationPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { appUrl, neutralizeSystemMetadataSentinel } from "@reintersect/effect/utils";
import { Context, Effect, Match, Schema } from "effect";
import { isNativeTextAttachment } from "#ai/nativeAttachments";
import { MAX_NATIVE_TOOL_FILE_BYTES, nativeModality } from "#ai/nativeFileOutput";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import {
  type AccessibleAsset,
  ASSET_ID_DESCRIPTION,
  AssetNotFoundError,
  loadAccessibleAsset,
} from "#assets/accessibleAsset";
import { AssetKind, assetKind, assetSourceOf } from "#assets/assetDocument";
import { DERIVATION_MAX_BYTES } from "#assets/deriveAsset";
import { extractPdfText } from "#assets/pdfText";
import { readUploadBytes } from "#assets/readUploadBytes";
import {
  assetNote,
  type VideoAssetViewOptions,
  ViewAssetVideo,
  videoAssetView,
} from "./viewAssetVideo";

export interface AssetViewContextValue {
  readonly codingEnabled: boolean;
  readonly inputModalities: ReadonlyArray<string>;
}

export class AssetViewContext extends Context.Tag("@reintersect/background-jobs/AssetViewContext")<
  AssetViewContext,
  AssetViewContextValue
>() {}

export const nativeTooLargeNote = (codingEnabled: boolean) =>
  assetNote({
    codingEnabled,
    sandboxAction: "put it in the sandbox and shrink it there",
    summary: "This file is larger than the 20 MB native input limit.",
  });

export const ViewAsset = Tool.make("ViewAsset", {
  parameters: {
    assetId: Schema.propertySignature(EntityId).annotations({ description: ASSET_ID_DESCRIPTION }),
    fromSeconds: Schema.optional(Schema.NonNegativeInt).annotations({
      description:
        "Videos only: first second of the transcript section to read. Omit to start at 0:00.",
    }),
    toSeconds: Schema.optional(Schema.NonNegativeInt).annotations({
      description:
        "Videos only: last second of the transcript section to read. Omit to read to the end, up to the size cap.",
    }),
  },
  description:
    'Open one workspace attachment by asset ID. Images and PDFs come back as native content when this model can read them, text files come back inline, and PDFs come back as extracted text when the model cannot read PDFs. Use it after seeing an [image "…" asset:ID], [video "…" (m:ss) asset:ID] or [file "…" asset:ID] marker or an attachments list and the answer depends on the file\'s contents. When coding tools are available, DownloadAsset puts the file in the sandbox instead, for files this tool cannot show or for work with commands. Videos come back as a timestamped transcript plus a few still frames, never the video itself; pass fromSeconds/toSeconds to read part of a long transcript.',
  dependencies: [CurrentUser, PrismaService, S3Service, AssetViewContext],
  success: Schema.Struct({
    assetId: Schema.String,
    fileName: Schema.String,
    mediaCategory: AssetKind,
    fileSize: Schema.NonNegativeInt,
    delivery: Schema.Literal("native", "text", "unsupported").pipe(
      Schema.annotations({
        description:
          "native: the file follows as model content, visible only in the turn that opened it; a later turn must call ViewAsset again to see it. text: read the text field; for a video, still frames may follow as images in this turn only. unsupported: read the note.",
      }),
    ),
    text: Schema.optional(Schema.String),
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

const assetUrl = Effect.fn("ai.ViewAsset.assetUrl")(function* (asset: AccessibleAsset) {
  const db = yield* PrismaService;

  return yield* Match.value(asset).pipe(
    Match.when({ uploadLocation: "Post", locationId: Match.string }, ({ locationId }) =>
      db.teamMessageBoardPost
        .findUnique({
          where: { id: locationId },
          select: { id: true, team: { select: { slug: true } } },
        })
        .pipe(
          Effect.map((post) =>
            post === null
              ? appUrl
              : getConversationPermalink({
                  origin: appUrl,
                  postId: post.id,
                  teamSlug: post.team.slug,
                }),
          ),
        ),
    ),
    Match.when({ uploadLocation: "Comment", locationId: Match.string }, ({ locationId }) =>
      db.teamMessageBoardPostComment
        .findUnique({
          where: { id: locationId },
          select: {
            id: true,
            postId: true,
            repliesToId: true,
            post: { select: { team: { select: { slug: true } } } },
          },
        })
        .pipe(
          Effect.map((reply) =>
            reply === null
              ? appUrl
              : getReplyPermalink({
                  origin: appUrl,
                  parentReplyId: reply.repliesToId,
                  postId: reply.postId,
                  replyId: reply.id,
                  teamSlug: reply.post.team.slug,
                }),
          ),
        ),
    ),
    Match.when({ agentConversationId: Match.string }, ({ agentConversationId }) =>
      Effect.succeed(
        getAgentConversationPermalink({ origin: appUrl, conversationId: agentConversationId }),
      ),
    ),
    Match.orElse(() => Effect.succeed(appUrl)),
  );
});

const textDecoder = new TextDecoder("utf-8", { fatal: false });

interface UnsupportedNoteOptions {
  readonly asset: AccessibleAsset;
  readonly codingEnabled: boolean;
  readonly modalityAccepted: boolean;
}

const unsupportedNote = ({ asset, codingEnabled, modalityAccepted }: UnsupportedNoteOptions) =>
  modalityAccepted
    ? nativeTooLargeNote(codingEnabled)
    : assetNote({
        codingEnabled,
        ...Match.value(assetKind(asset.mimeType)).pipe(
          Match.when("image", () => ({
            summary: "This model cannot view images.",
            sandboxAction: "inspect the file in the sandbox",
          })),
          Match.when("text", () => ({
            summary: "This text file is too large to show inline.",
            sandboxAction: "read it in the sandbox",
          })),
          Match.orElse(() => ({
            summary: "This file type cannot be shown here.",
            sandboxAction: "inspect it in the sandbox",
          })),
        ),
      });

interface PdfTextViewOptions {
  readonly asset: AccessibleAsset;
  readonly codingEnabled: boolean;
}

const pdfTextView = Effect.fn("ai.ViewAsset.pdfText")(function* ({
  asset,
  codingEnabled,
}: PdfTextViewOptions) {
  const unsupported = (summary: string) => ({
    delivery: "unsupported" as const,
    note: assetNote({ codingEnabled, sandboxAction: "inspect it in the sandbox", summary }),
  });

  if (asset.fileSize > DERIVATION_MAX_BYTES) {
    return unsupported("This PDF is too large to read here.");
  }

  const bytes = yield* withSafeToolFailure(readUploadBytes(asset));

  return yield* extractPdfText(bytes).pipe(
    Effect.map(({ text }) => ({
      delivery: "text" as const,
      text: neutralizeSystemMetadataSentinel(text),
      note: assetNote({
        codingEnabled,
        sandboxAction: "inspect layout or figures",
        summary: "Extracted text only.",
      }),
    })),
    Effect.catchTags({
      PdfTextError: () => Effect.succeed(unsupported("The text of this PDF could not be read.")),
      AssetRuntimeUnavailableError: (error) => withSafeToolFailure(Effect.fail(error)),
    }),
  );
});

type AssetViewOptions = AssetViewContextValue & VideoAssetViewOptions;

const assetView = Effect.fn("ai.ViewAsset.view")(function* ({
  asset,
  codingEnabled,
  inputModalities,
  fromSeconds,
  toSeconds,
}: AssetViewOptions) {
  if (assetKind(asset.mimeType) === "video") {
    return yield* videoAssetView({ asset, codingEnabled, inputModalities, fromSeconds, toSeconds });
  }

  const modality = nativeModality(asset.mimeType);
  const modalityAccepted = modality !== undefined && inputModalities.includes(modality);

  if (modalityAccepted && asset.fileSize <= MAX_NATIVE_TOOL_FILE_BYTES) {
    return { delivery: "native" as const };
  }
  if (modality === "pdf") return yield* pdfTextView({ asset, codingEnabled });
  if (isNativeTextAttachment(asset)) {
    const bytes = yield* withSafeToolFailure(readUploadBytes(asset));

    return {
      delivery: "text" as const,
      text: neutralizeSystemMetadataSentinel(textDecoder.decode(bytes)),
    };
  }

  return {
    delivery: "unsupported" as const,
    note: unsupportedNote({ asset, codingEnabled, modalityAccepted }),
  };
});

export const ViewAssetLive = Effect.fn("ai.ViewAssetLive")(function* ({
  assetId,
  fromSeconds,
  toSeconds,
}: Tool.Parameters<typeof ViewAsset>): EffectToolFn<typeof ViewAsset> {
  const context = yield* AssetViewContext;

  const asset = yield* loadAccessibleAsset(assetId);
  const url = yield* withSafeToolFailure(assetUrl(asset));
  const view = yield* assetView({ ...context, asset, fromSeconds, toSeconds });
  const mediaCategory = assetKind(asset.mimeType);

  yield* Effect.annotateCurrentSpan({
    "asset.delivery": view.delivery,
    "asset.media_category": mediaCategory,
    "asset.source": assetSourceOf(asset) ?? "unknown",
  });

  return {
    assetId: asset.id,
    fileName: asset.fileName,
    mediaCategory,
    fileSize: asset.fileSize,
    url,
    ...view,
  };
});
