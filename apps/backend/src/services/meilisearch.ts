import { Effect, Schema, Option, Config, Redacted } from "effect";
import { Meilisearch, type EnqueuedTask, type Index } from "meilisearch";
import type {
  CirclesIndexDocument,
  CommentsIndexDocument,
  MeiliIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsIndexDocument,
} from "@/meilisearch";
import { Resource } from "@/resource";

export class MeilisearchError extends Schema.TaggedError<MeilisearchError>("MeilisearchError")(
  "MeilisearchError",
  {
    originalError: Schema.Option(Schema.Any),
  }
) {}

export interface MeilisearchIndexEffects<TIndexDocument extends MeiliIndexDocument> {
  addDocument: (document: TIndexDocument) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  addDocuments: (documents: TIndexDocument[]) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  deleteDocument: (documentId: string) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  updateDocument: (
    document: Partial<TIndexDocument>
  ) => Effect.Effect<EnqueuedTask, MeilisearchError>;
  updateDocuments: (
    documents: Partial<TIndexDocument>[]
  ) => Effect.Effect<EnqueuedTask, MeilisearchError>;
}

export const createMeilisearchIndexEffects = <TIndexDocument extends MeiliIndexDocument>(
  index: Index<TIndexDocument>,
  indexName: MeiliIndexName
): MeilisearchIndexEffects<TIndexDocument> => {
  return {
    addDocument: (document: TIndexDocument) =>
      Effect.tryPromise({
        try: async () => await index.addDocuments([document], { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
      }).pipe(
        Effect.withSpan("meilisearch.addDocument"),
        Effect.tap(() =>
          Effect.annotateCurrentSpan({
            documentId: document.id,
            indexUid: index.uid,
            document: document,
            indexName: indexName,
          })
        )
      ),
    addDocuments: (documents: TIndexDocument[]) =>
      Effect.tryPromise({
        try: async () => await index.addDocuments(documents, { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
      }).pipe(
        Effect.withSpan("meilisearch.addDocuments"),
        Effect.tap(() =>
          Effect.annotateCurrentSpan({
            documentIds: documents.map((document) => document.id),
            indexUid: index.uid,
            indexName: indexName,
            documents: documents,
          })
        )
      ),
    deleteDocument: (documentId: string) =>
      Effect.tryPromise({
        try: async () => await index.deleteDocument(documentId),
        catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
      }).pipe(
        Effect.withSpan("meilisearch.deleteDocument"),
        Effect.tap(() =>
          Effect.annotateCurrentSpan({
            documentId: documentId,
            indexUid: index.uid,
            indexName: indexName,
          })
        )
      ),
    updateDocument: (document: Partial<TIndexDocument>) =>
      Effect.tryPromise({
        try: async () => await index.updateDocuments([document], { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
      }).pipe(
        Effect.withSpan("meilisearch.updateDocument"),
        Effect.tap(() =>
          Effect.annotateCurrentSpan({
            documentId: document.id,
            indexUid: index.uid,
            indexName: indexName,
            document: document,
          })
        )
      ),
    updateDocuments: (documents: Partial<TIndexDocument>[]) =>
      Effect.tryPromise({
        try: async () => await index.updateDocuments(documents, { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: Option.some(error) }),
      }).pipe(
        Effect.withSpan("meilisearch.updateDocuments"),
        Effect.tap(() =>
          Effect.annotateCurrentSpan({
            documentIds: documents.map((document) => document.id),
            indexUid: index.uid,
            indexName: indexName,
            documents: documents,
          })
        )
      ),
  };
};

export class MeilisearchService extends Effect.Service<MeilisearchService>()(
  "@reintersect/backend/meilisearch/MeilisearchService",
  {
    effect: Effect.gen(function* () {
      const resource = yield* Resource;
      const meilisearchUrl = yield* Config.string("MEILISEARCH_URL");
      const appStage = yield* Config.string("APP_STAGE");
      const meilisearchMasterKey =
        appStage === "local-dev"
          ? "masterKey"
          : Redacted.value(yield* resource.get("MEILISEARCH_MASTER_KEY")).value;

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
        "members"
      );
      const circlesIndexEffects = createMeilisearchIndexEffects<CirclesIndexDocument>(
        circlesIndex,
        "circles"
      );
      const postsIndexEffects = createMeilisearchIndexEffects<PostsIndexDocument>(
        postsIndex,
        "posts"
      );
      const commentsIndexEffects = createMeilisearchIndexEffects<CommentsIndexDocument>(
        commentsIndex,
        "comments"
      );

      return {
        members: membersIndexEffects,
        circles: circlesIndexEffects,
        posts: postsIndexEffects,
        comments: commentsIndexEffects,
      };
    }),
    dependencies: [Resource.Default],
  }
) {}
