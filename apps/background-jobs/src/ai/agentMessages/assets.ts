import type { AssetView } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { untrustedText } from "@reintersect/effect/utils";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe, String } from "effect";
import { transcriptViewStatus, videoViewStatus } from "#assets/videoAsset";

const MS_PER_SECOND = 1000;

interface LoadMessageAssetsOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly documents: ReadonlyArray<JSONContent>;
}

const presentSummary = (...candidates: ReadonlyArray<string>) =>
  pipe(
    Array.map(candidates, String.trim),
    Array.findFirst(String.isNonEmpty),
    Option.map(untrustedText),
    Option.getOrUndefined,
  );

const positive = (value: number | null | undefined) =>
  Option.getOrUndefined(Option.filter(Option.fromNullable(value), (count) => count > 0));

export const loadMessageAssets = Effect.fn("ai.agentMessages.assets")(function* ({
  messageIds,
  documents,
}: LoadMessageAssetsOptions) {
  const db = yield* PrismaService;

  const assetIds = Array.dedupe(Array.flatMap(documents, getUploadAssetIds));

  if (!(Array.isNonEmptyReadonlyArray(assetIds) && Array.isNonEmptyReadonlyArray(messageIds))) {
    return HashMap.empty<string, AssetView>();
  }

  const uploads = yield* db.fileUpload.findMany({
    where: {
      id: { in: assetIds },
      status: "Uploaded",
      OR: [
        { locationId: { in: [...messageIds] } },
        { commentId: { in: [...messageIds] } },
        { memberChatMessageId: { in: [...messageIds] } },
      ],
    },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      fileSize: true,
      pageCount: true,
      derivative: { select: { summaryShort: true, summaryText: true, partCount: true } },
      videoAsset: { select: { durationMs: true, status: true, transcriptStatus: true } },
    },
  });

  return HashMap.fromIterable(
    Array.map(
      uploads,
      ({ id, fileName, mimeType, fileSize, pageCount, derivative, videoAsset }) =>
        [
          id,
          {
            title: fileName,
            mimeType,
            sizeBytes: positive(fileSize),
            summary: presentSummary(derivative?.summaryShort ?? "", derivative?.summaryText ?? ""),
            pageCount: positive(pageCount ?? derivative?.partCount),
            durationSeconds: Option.getOrUndefined(
              Option.map(
                Option.fromNullable(positive(videoAsset?.durationMs)),
                (millis) => millis / MS_PER_SECOND,
              ),
            ),
            ...Option.match(Option.fromNullable(videoAsset), {
              onNone: () => ({}),
              onSome: (video) => ({
                videoStatus: videoViewStatus(video),
                transcript: transcriptViewStatus(video.transcriptStatus),
              }),
            }),
          } satisfies AssetView,
        ] as const,
    ),
  );
});
