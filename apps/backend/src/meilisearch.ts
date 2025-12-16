import { JsonValue } from "@reintersect/database";
import { Config, Data, Effect } from "effect";
import { EnqueuedTask, Index, Meilisearch } from "meilisearch";
import { Resource } from "sst";
import { ResourceService } from "./resource";

export type MeiliIndexName = keyof MeiliIndexByName;

export interface MembersIndexDocument {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  subtitle?: string;
  avatar?: string;
  orgId: string;
  createdAt: number;
  name: string;
  email: string;
}

export interface CirclesIndexDocument {
  id: string;
  name: string;
  emoji: string;
  slug: string;
  image?: string;
  orgId: string;
}

export interface PostsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  title: JsonValue;
  titleMarkdown: string;
  titleWithoutMarkdown: string;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  summary: string;
  summaryWithoutMarkdown: string;
  betterTitle: string;
  authorFirstName: string;
  authorLastName: string;
  authorEmail: string;
  authorAvatar?: string;
  authorSubtitle?: string;
  createdAt: number;
  teamSlug: string;
  teamEmoji: string;
  teamName: string;
}

export interface CommentsIndexDocument {
  id: string;
  orgId: string;
  teamId: string;
  teamSlug: string;
  teamEmoji: string;
  teamName: string;
  postId: string;
  createdAt: number;
  content: JsonValue;
  contentMarkdown: string;
  contentWithoutMarkdown: string;
  authorFirstName: string;
  authorLastName: string;
  authorEmail: string;
  authorAvatar?: string;
  authorSubtitle?: string;
  repliesToPostId: string;
  repliesToPostTitleMarkdown: string;
  repliesToPostSummaryMarkdown: string;
}

export type MeiliIndexDocument =
  | MembersIndexDocument
  | CirclesIndexDocument
  | PostsIndexDocument
  | CommentsIndexDocument;

export type MeiliIndexByName = {
  members: MembersIndexDocument;
  circles: CirclesIndexDocument;
  posts: PostsIndexDocument;
  comments: CommentsIndexDocument;
};

export const getMeiliIndex = (indexName: MeiliIndexName) =>
  meili.index<MeiliIndexByName[typeof indexName]>(indexName);

if (!process.env.MEILISEARCH_URL) {
  throw new Error("MEILISEARCH_URL is not set");
}

export const meili = new Meilisearch({
  host: process.env.MEILISEARCH_URL,
  apiKey:
    process.env.APP_STAGE === "local-dev" ? "masterKey" : Resource.MEILISEARCH_MASTER_KEY.value,
});

export class MeilisearchError extends Data.TaggedError("MeilisearchError")<{
  readonly originalError: Error;
}> {}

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
  index: Index<TIndexDocument>
): MeilisearchIndexEffects<TIndexDocument> => {
  return {
    addDocument: (document: TIndexDocument) =>
      Effect.tryPromise({
        try: async () => await index.addDocuments([document], { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: error as Error }),
      }),
    addDocuments: (documents: TIndexDocument[]) =>
      Effect.tryPromise({
        try: async () => await index.addDocuments(documents, { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: error as Error }),
      }),
    deleteDocument: (documentId: string) =>
      Effect.tryPromise({
        try: async () => await index.deleteDocument(documentId),
        catch: (error) => new MeilisearchError({ originalError: error as Error }),
      }),
    updateDocument: (document: Partial<TIndexDocument>) =>
      Effect.tryPromise({
        try: async () => await index.updateDocuments([document], { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: error as Error }),
      }),
    updateDocuments: (documents: Partial<TIndexDocument>[]) =>
      Effect.tryPromise({
        try: async () => await index.updateDocuments(documents, { primaryKey: "id" }),
        catch: (error) => new MeilisearchError({ originalError: error as Error }),
      }),
  };
};

export class MeilisearchService extends Effect.Service<MeilisearchService>()(
  "@reintersect/backend/meilisearch/MeilisearchService",
  {
    effect: Effect.gen(function* () {
      const resource = yield* ResourceService;
      const meilisearchUrl = yield* Config.string("MEILISEARCH_URL");
      const appStage = yield* Config.string("APP_STAGE");
      const meilisearchMasterKey =
        appStage === "local-dev"
          ? "masterKey"
          : (yield* resource.get("MEILISEARCH_MASTER_KEY")).value;

      const meilisearch = new Meilisearch({
        host: meilisearchUrl,
        apiKey: meilisearchMasterKey,
      });

      const membersIndex = meilisearch.index<MembersIndexDocument>("members");
      const circlesIndex = meilisearch.index<CirclesIndexDocument>("circles");
      const postsIndex = meilisearch.index<PostsIndexDocument>("posts");
      const commentsIndex = meilisearch.index<CommentsIndexDocument>("comments");

      const membersIndexEffects = createMeilisearchIndexEffects<MembersIndexDocument>(membersIndex);
      const circlesIndexEffects = createMeilisearchIndexEffects<CirclesIndexDocument>(circlesIndex);
      const postsIndexEffects = createMeilisearchIndexEffects<PostsIndexDocument>(postsIndex);
      const commentsIndexEffects =
        createMeilisearchIndexEffects<CommentsIndexDocument>(commentsIndex);

      return {
        members: membersIndexEffects,
        circles: circlesIndexEffects,
        posts: postsIndexEffects,
        comments: commentsIndexEffects,
      };
    }),
  }
) {}
