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
  }
>() {}

const fakeEnqueuedTask: EnqueuedTask = {
  taskUid: 0,
  indexUid: "test",
  status: "enqueued",
  type: "documentAdditionOrUpdate",
  enqueuedAt: new Date().toISOString(),
};

const createTestIndexEffects = <T extends MeiliIndexDocument>(
  getDocs: Effect.Effect<IndexDocuments<T>>,
): MeilisearchIndexEffects<T> => ({
  addDocument: (document: T) =>
    Effect.gen(function* () {
      const docs = yield* getDocs;
      docs.added.push(document);
      return fakeEnqueuedTask;
    }),
  addDocuments: (documents: T[]) =>
    Effect.gen(function* () {
      const docs = yield* getDocs;
      docs.added.push(...documents);
      return fakeEnqueuedTask;
    }),
  deleteDocument: (documentId: string) =>
    Effect.gen(function* () {
      const docs = yield* getDocs;
      docs.deleted.push(documentId);
      return fakeEnqueuedTask;
    }),
  deleteDocuments: (params: DocumentsDeletionQuery | DocumentsIds) =>
    Effect.gen(function* () {
      const docs = yield* getDocs;
      if (Array.isArray(params)) {
        docs.deleted.push(...params.map(String));
      } else {
        docs.deletedByFilter.push(params);
      }
      return fakeEnqueuedTask;
    }),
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
});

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

    return {
      getMembers: Effect.succeed(members),
      getCircles: Effect.succeed(circles),
      getPosts: Effect.succeed(posts),
      getComments: Effect.succeed(comments),
      getWaitedTaskUids: Effect.succeed(waitedTaskUids),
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
      members: createTestIndexEffects(meili.getMembers),
      circles: createTestIndexEffects(meili.getCircles),
      posts: createTestIndexEffects(meili.getPosts),
      comments: createTestIndexEffects(meili.getComments),
    };
  }),
);

export const MeilisearchTestLayer = Layer.mergeAll(
  MeilisearchTestLive,
  MeilisearchTestService.pipe(Layer.provide(MeilisearchTestLive)),
);
