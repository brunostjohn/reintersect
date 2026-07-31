import type { DocumentsDeletionQuery, DocumentsIds, EnqueuedTask } from "meilisearch";
import type { MeilisearchIndexEffects } from "#services/meilisearch";
import type { MeiliIndexDocument, MeiliIndexName } from "#types/index";
import { Array, Effect } from "effect";

export interface MeilisearchTestIndexDocuments<T extends MeiliIndexDocument> {
  added: T[];
  deleted: string[];
  deletedByFilter: DocumentsDeletionQuery[];
  updated: Partial<T>[];
}

export interface MeilisearchTestDocumentIdsState {
  readonly addDocumentIds: (
    indexName: MeiliIndexName,
    documentIds: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
  readonly getDocumentIds: (indexName: MeiliIndexName) => Effect.Effect<ReadonlyArray<string>>;
  readonly removeDocumentIds: (
    indexName: MeiliIndexName,
    documentIds: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
}

const FAKE_ENQUEUED_TASK: EnqueuedTask = {
  taskUid: 0,
  indexUid: "test",
  status: "enqueued",
  type: "documentAdditionOrUpdate",
  enqueuedAt: new Date().toISOString(),
};

const TEST_DOCUMENT_IDS_PAGE_SIZE = 1000;

interface CreateTestIndexEffectsOptions<T extends MeiliIndexDocument> {
  readonly getDocs: Effect.Effect<MeilisearchTestIndexDocuments<T>>;
  readonly indexName: MeiliIndexName;
  readonly state: MeilisearchTestDocumentIdsState;
}

export const createMeilisearchTestIndexEffects = <T extends MeiliIndexDocument>(
  options: CreateTestIndexEffectsOptions<T>,
): MeilisearchIndexEffects<T> => ({
  addDocument: (document: T) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      docs.added.push(document);
      yield* options.state.addDocumentIds(options.indexName, [document.id]);
      return FAKE_ENQUEUED_TASK;
    }),
  addDocuments: (documents: T[]) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      docs.added.push(...documents);
      yield* options.state.addDocumentIds(
        options.indexName,
        Array.map(documents, (document) => document.id),
      );
      return FAKE_ENQUEUED_TASK;
    }),
  deleteDocument: (documentId: string) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      docs.deleted.push(documentId);
      yield* options.state.removeDocumentIds(options.indexName, [documentId]);
      return FAKE_ENQUEUED_TASK;
    }),
  deleteDocuments: (params: DocumentsDeletionQuery | DocumentsIds) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      if (globalThis.Array.isArray(params)) {
        const ids = Array.map(params, (id) => String(id));
        docs.deleted.push(...ids);
        yield* options.state.removeDocumentIds(options.indexName, ids);
      } else {
        docs.deletedByFilter.push(params);
      }
      return FAKE_ENQUEUED_TASK;
    }),
  listDocumentIdsPage: Effect.fn("meilisearch.listDocumentIdsPage.test")(function* (
    offset: number,
  ) {
    const allIds = yield* options.state.getDocumentIds(options.indexName);

    return {
      ids: Array.take(Array.drop(allIds, offset), TEST_DOCUMENT_IDS_PAGE_SIZE),
      limit: TEST_DOCUMENT_IDS_PAGE_SIZE,
      offset,
      total: allIds.length,
    };
  }),
  updateDocument: (document: Partial<T>) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      docs.updated.push(document);
      return FAKE_ENQUEUED_TASK;
    }),
  updateDocuments: (documents: Partial<T>[]) =>
    Effect.gen(function* () {
      const docs = yield* options.getDocs;
      docs.updated.push(...documents);
      return FAKE_ENQUEUED_TASK;
    }),
});

export const createMeilisearchTestIndexDocuments = <
  T extends MeiliIndexDocument,
>(): MeilisearchTestIndexDocuments<T> => ({
  added: [],
  deleted: [],
  deletedByFilter: [],
  updated: [],
});
