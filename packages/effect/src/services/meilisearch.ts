import type {
  CirclesIndexDocument,
  CommentsIndexDocument,
  MeiliIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsIndexDocument,
} from "@/types";
import { Config, Effect, Option, Redacted } from "effect";
import { type EnqueuedTask, type Index, type KeysQuery, Meilisearch } from "meilisearch";
import {
  MeilisearchAddDocumentCause,
  MeilisearchAddDocumentsCause,
  MeilisearchDeleteDocumentCause,
  MeilisearchError,
  MeilisearchGetKeysCause,
  MeilisearchUpdateDocumentCause,
  MeilisearchUpdateDocumentsCause,
} from "@/errors";

export interface MeilisearchIndexEffects<TIndexDocument extends MeiliIndexDocument> {
  addDocument: (document: TIndexDocument) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  addDocuments: (documents: TIndexDocument[]) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  deleteDocument: (documentId: string) => Effect.Effect<EnqueuedTask, MeilisearchError>;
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
          document: document,
          indexName: indexName,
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
          documentIds: documents.map((document) => document.id),
          indexUid: index.uid,
          indexName: indexName,
          documents: documents,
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
      Effect.tap(() =>
        Effect.annotateCurrentSpan({
          documentId: documentId,
          indexUid: index.uid,
          indexName: indexName,
        }),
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
          indexName: indexName,
          document: document,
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
          documentIds: documents.map((document) => document.id),
          indexUid: index.uid,
          indexName: indexName,
          documents: documents,
        }),
      ),
    ),
});

export class MeilisearchService extends Effect.Service<MeilisearchService>()(
  "@reintersect/backend/meilisearch/MeilisearchService",
  {
    effect: Effect.gen(function* () {
      const meilisearchUrl = yield* Config.string("MEILISEARCH_URL");
      const appStage = yield* Config.string("APP_STAGE");
      const meilisearchMasterKey =
        appStage === "local-dev"
          ? "masterKey"
          : Redacted.value(yield* Config.redacted("MEILISEARCH_MASTER_KEY"));

      const meilisearch = new Meilisearch({
        host: meilisearchUrl,
        apiKey: meilisearchMasterKey,
      });

      const membersIndex = meilisearch.index<MembersIndexDocument>("members");
      const circlesIndex = meilisearch.index<CirclesIndexDocument>("circles");
      const postsIndex = meilisearch.index<PostsIndexDocument>("posts");
      const commentsIndex = meilisearch.index<CommentsIndexDocument>("comments");

      const membersIndexEffects = createMeilisearchIndexEffects<MembersIndexDocument>(
        membersIndex,
        "members",
      );
      const circlesIndexEffects = createMeilisearchIndexEffects<CirclesIndexDocument>(
        circlesIndex,
        "circles",
      );
      const postsIndexEffects = createMeilisearchIndexEffects<PostsIndexDocument>(
        postsIndex,
        "posts",
      );
      const commentsIndexEffects = createMeilisearchIndexEffects<CommentsIndexDocument>(
        commentsIndex,
        "comments",
      );

      return {
        getKeys: Effect.fn("meilisearch.getKeys")(function* (params: KeysQuery) {
          return yield* Effect.tryPromise({
            try: async () => await meilisearch.getKeys(params),
            catch: (error) =>
              new MeilisearchError({
                cause: new MeilisearchGetKeysCause({
                  originalError: Option.some(error),
                  message: "Failed to get keys",
                }),
              }),
          });
        }),
        members: membersIndexEffects,
        circles: circlesIndexEffects,
        posts: postsIndexEffects,
        comments: commentsIndexEffects,
      };
    }),
  },
) {}
