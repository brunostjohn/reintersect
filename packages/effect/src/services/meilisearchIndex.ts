import type { DocumentsDeletionQuery, DocumentsIds, EnqueuedTask, Index } from "meilisearch";
import type { MeiliIndexDocument, MeiliIndexName } from "#types/index";
import { Array, Effect, Option } from "effect";
import {
  MeilisearchAddDocumentCause,
  MeilisearchAddDocumentsCause,
  MeilisearchDeleteDocumentCause,
  MeilisearchError,
  MeilisearchListDocumentIdsCause,
  MeilisearchUpdateDocumentCause,
  MeilisearchUpdateDocumentsCause,
} from "#errors/index";

const MEILISEARCH_DOCUMENT_IDS_PAGE_SIZE = 1000;

export interface MeilisearchDocumentIdsPage {
  readonly ids: ReadonlyArray<string>;
  readonly limit: number;
  readonly offset: number;
  readonly total: number;
}

export interface MeilisearchIndexEffects<TIndexDocument extends MeiliIndexDocument> {
  addDocument: (document: TIndexDocument) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  addDocuments: (documents: TIndexDocument[]) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  deleteDocument: (documentId: string) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  deleteDocuments: (
    params: DocumentsDeletionQuery | DocumentsIds,
  ) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  listDocumentIdsPage: (
    offset: number,
  ) => Effect.Effect<MeilisearchDocumentIdsPage, MeilisearchError>;
  updateDocument: (
    document: Partial<TIndexDocument>,
  ) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  updateDocuments: (
    documents: Partial<TIndexDocument>[],
  ) => Effect.Effect<EnqueuedTask, MeilisearchError>;
}

export const createMeilisearchIndexEffects = <TIndexDocument extends MeiliIndexDocument>(
  index: Index<TIndexDocument>,
  indexName: MeiliIndexName,
): MeilisearchIndexEffects<TIndexDocument> => ({
  addDocument: (document: TIndexDocument) =>
    Effect.tryPromise({
      try: async () => await index.addDocuments([document], { primaryKey: "id" }),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchAddDocumentCause({
            originalError: Option.some(error),
            message: `Failed to add document ${document.id} to index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.addDocument"),
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          documentId: document.id,
          indexUid: index.uid,
          indexName,
        }),
      ),
    ),
  addDocuments: (documents: TIndexDocument[]) =>
    Effect.tryPromise({
      try: async () => await index.addDocuments(documents, { primaryKey: "id" }),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchAddDocumentsCause({
            originalError: Option.some(error),
            message: `Failed to add documents to index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.addDocuments"),
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          documentIds: Array.map(documents, (document) => document.id),
          indexUid: index.uid,
          indexName,
        }),
      ),
    ),
  deleteDocument: (documentId: string) =>
    Effect.tryPromise({
      try: async () => await index.deleteDocument(documentId),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchDeleteDocumentCause({
            originalError: Option.some(error),
            message: `Failed to delete document ${documentId} from index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.deleteDocument"),
      Effect.tap(() => Effect.annotateCurrentSpan({ documentId, indexUid: index.uid, indexName })),
    ),
  deleteDocuments: (params) =>
    Effect.tryPromise({
      try: async () => await index.deleteDocuments(params),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchDeleteDocumentCause({
            originalError: Option.some(error),
            message: `Failed to delete documents from index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.deleteDocuments"),
      Effect.tap(() => Effect.annotateCurrentSpan({ indexUid: index.uid, indexName })),
    ),
  listDocumentIdsPage: Effect.fn("meilisearch.listDocumentIdsPage")((offset: number) =>
    Effect.tryPromise({
      try: async () =>
        await index.getDocuments({
          fields: ["id"],
          limit: MEILISEARCH_DOCUMENT_IDS_PAGE_SIZE,
          offset,
        }),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchListDocumentIdsCause({
            originalError: Option.some(error),
            message: `Failed to list document IDs from index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.map(({ results, total }) => ({
        ids: Array.map(results, (document) => document.id),
        limit: MEILISEARCH_DOCUMENT_IDS_PAGE_SIZE,
        offset,
        total,
      })),
      Effect.withSpan("meilisearch.listDocumentIdsPage"),
      Effect.tap(() => Effect.annotateCurrentSpan({ indexUid: index.uid, indexName, offset })),
    ),
  ),
  updateDocument: (document: Partial<TIndexDocument>) =>
    Effect.tryPromise({
      try: async () => await index.updateDocuments([document], { primaryKey: "id" }),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchUpdateDocumentCause({
            originalError: Option.some(error),
            message: `Failed to update document ${document.id} in index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.updateDocument"),
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          documentId: document.id,
          indexUid: index.uid,
          indexName,
        }),
      ),
    ),
  updateDocuments: (documents: Partial<TIndexDocument>[]) =>
    Effect.tryPromise({
      try: async () => await index.updateDocuments(documents, { primaryKey: "id" }),
      catch: (error) =>
        new MeilisearchError({
          cause: new MeilisearchUpdateDocumentsCause({
            originalError: Option.some(error),
            message: `Failed to update documents in index ${indexName}`,
          }),
        }),
    }).pipe(
      Effect.withSpan("meilisearch.updateDocuments"),
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          documentIds: Array.map(documents, (document) => document.id),
          indexUid: index.uid,
          indexName,
        }),
      ),
    ),
});
