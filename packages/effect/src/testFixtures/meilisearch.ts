import type {
  DocumentsDeletionQuery,
  DocumentsIds,
  EnqueuedTask,
  Key,
  KeysQuery,
  KeysResults,
} from "meilisearch";
import type { MeilisearchIndexEffects } from "#services/meilisearch";
import type {
  CirclesIndexDocument,
  CommentsIndexDocument,
  MeiliIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsIndexDocument,
} from "#types/index";
import { Context, Effect, Layer } from "effect";
import { MeilisearchService } from "#services/index";

interface IndexDocuments<T extends MeiliIndexDocument> {
  added: T[];
  deleted: string[];
  deletedByFilter: DocumentsDeletionQuery[];
  updated: Partial<T>[];
}

export class MeilisearchTest extends Context.Tag("@reintersect/effect/testFixtures/meilisearch")<
  MeilisearchTest,
  {
    getMembers: Effect.Effect<IndexDocuments<MembersIndexDocument>>;
    getCircles: Effect.Effect<IndexDocuments<CirclesIndexDocument>>;
    getPosts: Effect.Effect<IndexDocuments<PostsIndexDocument>>;
    getComments: Effect.Effect<IndexDocuments<CommentsIndexDocument>>;
    getWaitedTaskUids: Effect.Effect<number[]>;
    getDocumentIds: (indexName: MeiliIndexName) => Effect.Effect<ReadonlyArray<string>>;
    setDocumentIds: (
      indexName: MeiliIndexName,
      documentIds: ReadonlyArray<string>,
    ) => Effect.Effect<void>;
  }
>() {}

const fakeEnqueuedTask: EnqueuedTask = {
  taskUid: 0,
  indexUid: "test",
  status: "enqueued",
  type: "documentAdditionOrUpdate",
  enqueuedAt: new Date().toISOString(),
};

interface CreateTestIndexEffectsOptions<T extends MeiliIndexDocument> {
  readonly getDocs: Effect.Effect<IndexDocuments<T>>;
  readonly indexName: MeiliIndexName;
  readonly meilisearch: Context.Tag.Service<MeilisearchTest>;
}

const createTestIndexEffects = <T extends MeiliIndexDocument>({
  getDocs,
  indexName,
  meilisearch,
}: CreateTestIndexEffectsOptions<T>): MeilisearchIndexEffects<T> => {
  const addDocumentIds = (documentIds: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const currentIds = yield* meilisearch.getDocumentIds(indexName);
      yield* meilisearch.setDocumentIds(indexName, [...new Set([...currentIds, ...documentIds])]);
    });
  const removeDocumentIds = (documentIds: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const removedIds = new Set(documentIds);
      const currentIds = yield* meilisearch.getDocumentIds(indexName);
      yield* meilisearch.setDocumentIds(
        indexName,
        currentIds.filter((id) => !removedIds.has(id)),
      );
    });

  return {
    addDocument: (document: T) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        docs.added.push(document);
        yield* addDocumentIds([document.id]);
        return fakeEnqueuedTask;
      }),
    addDocuments: (documents: T[]) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        docs.added.push(...documents);
        yield* addDocumentIds(documents.map((document) => document.id));
        return fakeEnqueuedTask;
      }),
    deleteDocument: (documentId: string) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        docs.deleted.push(documentId);
        yield* removeDocumentIds([documentId]);
        return fakeEnqueuedTask;
      }),
    deleteDocuments: (params: DocumentsDeletionQuery | DocumentsIds) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        if (Array.isArray(params)) {
          const documentIds = params.map(String);
          docs.deleted.push(...documentIds);
          yield* removeDocumentIds(documentIds);
        } else {
          docs.deletedByFilter.push(params);
        }
        return fakeEnqueuedTask;
      }),
    listDocumentIdsPage: (offset: number) =>
      meilisearch.getDocumentIds(indexName).pipe(
        Effect.map((documentIds) => ({
          ids: documentIds.slice(offset, offset + 1000),
          limit: 1000,
          offset,
          total: documentIds.length,
        })),
      ),
    updateDocument: (document: Partial<T>) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        docs.updated.push(document);
        return fakeEnqueuedTask;
      }),
    updateDocuments: (documents: Partial<T>[]) =>
      Effect.gen(function* () {
        const docs = yield* getDocs;
        docs.updated.push(...documents);
        return fakeEnqueuedTask;
      }),
  };
};

const createIndexDocuments = <T extends MeiliIndexDocument>(): IndexDocuments<T> => ({
  added: [],
  deleted: [],
  deletedByFilter: [],
  updated: [],
});

const MeilisearchTestLive = Layer.effect(
  MeilisearchTest,
  Effect.sync(() => {
    const members = createIndexDocuments<MembersIndexDocument>();
    const circles = createIndexDocuments<CirclesIndexDocument>();
    const posts = createIndexDocuments<PostsIndexDocument>();
    const comments = createIndexDocuments<CommentsIndexDocument>();
    const waitedTaskUids: number[] = [];
    const documentIds = new Map<MeiliIndexName, ReadonlyArray<string>>();

    return {
      getMembers: Effect.succeed(members),
      getCircles: Effect.succeed(circles),
      getPosts: Effect.succeed(posts),
      getComments: Effect.succeed(comments),
      getWaitedTaskUids: Effect.succeed(waitedTaskUids),
      getDocumentIds: (indexName: MeiliIndexName) =>
        Effect.sync(() => documentIds.get(indexName) ?? []),
      setDocumentIds: (indexName: MeiliIndexName, ids: ReadonlyArray<string>) =>
        Effect.sync(() => {
          documentIds.set(indexName, ids);
        }),
    };
  }),
);

const MeilisearchTestService = Layer.effect(
  MeilisearchService,
  Effect.gen(function* () {
    const meili = yield* MeilisearchTest;

    return {
      _tag: "@reintersect/backend/meilisearch/MeilisearchService" as const,
      getKeys: Effect.fn("meilisearch.getKeys.test")(function* (_params: KeysQuery) {
        return yield* Effect.succeed({
          results: [] as Key[],
          offset: 0,
          limit: 20,
          total: 0,
        } as KeysResults);
      }),
      waitForTask: Effect.fn("meilisearch.waitForTask.test")(function* (taskUid: number) {
        const waitedTaskUids = yield* meili.getWaitedTaskUids;
        waitedTaskUids.push(taskUid);
        return undefined;
      }),
      members: createTestIndexEffects({
        getDocs: meili.getMembers,
        indexName: "members",
        meilisearch: meili,
      }),
      circles: createTestIndexEffects({
        getDocs: meili.getCircles,
        indexName: "circles",
        meilisearch: meili,
      }),
      posts: createTestIndexEffects({
        getDocs: meili.getPosts,
        indexName: "posts",
        meilisearch: meili,
      }),
      comments: createTestIndexEffects({
        getDocs: meili.getComments,
        indexName: "comments",
        meilisearch: meili,
      }),
    };
  }),
);

export const MeilisearchTestLayer = Layer.mergeAll(
  MeilisearchTestLive,
  MeilisearchTestService.pipe(Layer.provide(MeilisearchTestLive)),
);
