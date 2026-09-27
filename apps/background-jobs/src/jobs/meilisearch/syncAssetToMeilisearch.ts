import type { AssetsIndexDocument } from "@reintersect/effect/types";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema, Struct } from "effect";
import { createJob } from "#lib/jobs/index";
import { isVectorEmbeddingError, loadAssetDocument } from "./assetDocuments";
import {
  buildAssetPartDocuments,
  deleteAssetPartDocuments,
  loadIndexedAssetParts,
} from "./assetPartDocuments";

const replaceAssetPartDocuments = Effect.fn("meilisearch.replaceAssetPartDocuments")(function* (
  asset: AssetsIndexDocument,
) {
  const meilisearch = yield* MeilisearchService;

  const parts = yield* loadIndexedAssetParts(asset.id);
  const documents = buildAssetPartDocuments({ asset, parts });

  yield* deleteAssetPartDocuments(asset.id);
  yield* meilisearch.assetParts.addDocuments(Array.fromIterable(documents)).pipe(
    Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)),
    Effect.when(() => documents.length > 0),
  );
});

const indexAssetDocument = Effect.fn("meilisearch.indexAssetDocument")(function* (
  document: AssetsIndexDocument,
) {
  const meilisearch = yield* MeilisearchService;

  const task = yield* meilisearch.assets.addDocument(document);
  yield* meilisearch.waitForTask(task.taskUid);
});

const indexAssetDocumentWithFallback = (document: AssetsIndexDocument) =>
  indexAssetDocument(document).pipe(
    Effect.catchIf(
      (error) => document.thumbnailUrl !== undefined && isVectorEmbeddingError(error),
      () =>
        Effect.logWarning("Indexing the asset without its thumbnail after an embedding failure", {
          fileUploadId: document.id,
        }).pipe(Effect.zipRight(indexAssetDocument(Struct.omit(document, "thumbnailUrl")))),
    ),
  );

export const syncAssetToMeilisearch = Effect.fn("SyncAssetToMeilisearchJob.run")(function* ({
  fileUploadId,
}: {
  fileUploadId: string;
}) {
  const meilisearch = yield* MeilisearchService;

  const assetDocument = yield* loadAssetDocument(fileUploadId);

  yield* Option.match(assetDocument, {
    onNone: () =>
      meilisearch.assets.deleteDocument(fileUploadId).pipe(
        Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)),
        Effect.zipRight(deleteAssetPartDocuments(fileUploadId)),
      ),
    onSome: (document) =>
      indexAssetDocumentWithFallback(document).pipe(
        Effect.zipRight(replaceAssetPartDocuments(document)),
      ),
  });
});

export const SyncAssetToMeilisearch = createJob({
  id: "sync-asset-to-meilisearch",
  payload: Schema.Struct({ fileUploadId: Schema.String }),
  run: syncAssetToMeilisearch,
  concurrency: 2,
});
