import type { LinksIndexDocument } from "@reintersect/effect/types";
import type { LinkSyncReference } from "#services/searchSync";
import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option, Struct } from "effect";
import { SyncLinkToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncLinkToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { isVectorEmbeddingError } from "./assetDocuments";
import { linkDocumentId, loadLinkDocument } from "./linkDocuments";

const indexLinkDocument = Effect.fn("meilisearch.indexLinkDocument")(function* (
  document: LinksIndexDocument,
) {
  const meilisearch = yield* MeilisearchService;

  const task = yield* meilisearch.links.addDocument(document);
  yield* meilisearch.waitForTask(task.taskUid);
});

const indexLinkDocumentWithFallback = (document: LinksIndexDocument) =>
  indexLinkDocument(document).pipe(
    Effect.catchIf(
      (error) => document.thumbnailUrl !== undefined && isVectorEmbeddingError(error),
      () =>
        Effect.logWarning("Indexing the link without its thumbnail after an embedding failure", {
          connectorResourceId: document.connectorResourceId,
        }).pipe(Effect.zipRight(indexLinkDocument(Struct.omit(document, "thumbnailUrl")))),
    ),
  );

export const syncLinkToMeilisearch = Effect.fn("SyncLinkToMeilisearchJob.run")(function* (
  reference: LinkSyncReference,
) {
  const meilisearch = yield* MeilisearchService;

  const linkDocument = yield* loadLinkDocument(reference);

  yield* Option.match(linkDocument, {
    onNone: () =>
      meilisearch.links
        .deleteDocument(linkDocumentId(reference))
        .pipe(Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid))),
    onSome: indexLinkDocumentWithFallback,
  });
});

export const SyncLinkToMeilisearch = implementJob(SyncLinkToMeilisearchDefinition, {
  run: syncLinkToMeilisearch,
});
