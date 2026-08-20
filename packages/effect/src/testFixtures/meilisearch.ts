import type {
  FederatedMultiSearchParams,
  Hit,
  Key,
  KeysQuery,
  KeysResults,
  RecordAny,
} from "meilisearch";
import type {
  CirclesIndexDocument,
  CommentsIndexDocument,
  DecisionsIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsIndexDocument,
} from "#types/index";
import {
  Context,
  type Duration,
  Effect,
  Array as EffectArray,
  HashMap,
  HashSet,
  Layer,
  Option,
  pipe,
  Ref,
  Tuple,
} from "effect";
import { MeilisearchService } from "#services/index";
import {
  createMeilisearchTestIndexDocuments,
  createMeilisearchTestIndexEffects,
  type MeilisearchTestDocumentIdsState,
  type MeilisearchTestIndexDocuments,
} from "./meilisearchIndex";

export class MeilisearchTest extends Context.Tag("@reintersect/effect/testFixtures/meilisearch")<
  MeilisearchTest,
  {
    getMembers: Effect.Effect<MeilisearchTestIndexDocuments<MembersIndexDocument>>;
    getCircles: Effect.Effect<MeilisearchTestIndexDocuments<CirclesIndexDocument>>;
    getPosts: Effect.Effect<MeilisearchTestIndexDocuments<PostsIndexDocument>>;
    getComments: Effect.Effect<MeilisearchTestIndexDocuments<CommentsIndexDocument>>;
    getDecisions: Effect.Effect<MeilisearchTestIndexDocuments<DecisionsIndexDocument>>;
    getWaitedTaskUids: Effect.Effect<number[]>;
    getWaitedTaskTimeouts: Effect.Effect<Array<Duration.DurationInput | undefined>>;
    getDocumentIds: (indexName: MeiliIndexName) => Effect.Effect<ReadonlyArray<string>>;
    setDocumentIds: (
      indexName: MeiliIndexName,
      documentIds: ReadonlyArray<string>,
    ) => Effect.Effect<void>;
  }
>() {}

interface MeilisearchTestStateService extends MeilisearchTestDocumentIdsState {
  readonly fixture: Context.Tag.Service<MeilisearchTest>;
}

class MeilisearchTestState extends Context.Tag(
  "@reintersect/effect/testFixtures/MeilisearchTestState",
)<MeilisearchTestState, MeilisearchTestStateService>() {}

const emptyDocumentIdsEntry = (indexName: MeiliIndexName) =>
  Tuple.make(indexName, HashSet.empty<string>());

const MeilisearchTestStateLive = Layer.effect(
  MeilisearchTestState,
  Effect.gen(function* () {
    const members = createMeilisearchTestIndexDocuments<MembersIndexDocument>();
    const circles = createMeilisearchTestIndexDocuments<CirclesIndexDocument>();
    const posts = createMeilisearchTestIndexDocuments<PostsIndexDocument>();
    const comments = createMeilisearchTestIndexDocuments<CommentsIndexDocument>();
    const decisions = createMeilisearchTestIndexDocuments<DecisionsIndexDocument>();
    const waitedTaskUids: number[] = [];
    const waitedTaskTimeouts: Array<Duration.DurationInput | undefined> = [];
    const documentIds = yield* Ref.make(
      HashMap.make(
        emptyDocumentIdsEntry("members"),
        emptyDocumentIdsEntry("circles"),
        emptyDocumentIdsEntry("posts"),
        emptyDocumentIdsEntry("comments"),
        emptyDocumentIdsEntry("decisions"),
      ),
    );

    const getDocumentIds = Effect.fn("meilisearch.test.getDocumentIds")(function* (
      indexName: MeiliIndexName,
    ) {
      const idsByIndex = yield* Ref.get(documentIds);

      return pipe(
        HashMap.get(idsByIndex, indexName),
        Option.map(HashSet.toValues),
        Option.getOrElse(() => EffectArray.empty<string>()),
      );
    });
    const setDocumentIds = Effect.fn("meilisearch.test.setDocumentIds")(
      (indexName: MeiliIndexName, ids: ReadonlyArray<string>) =>
        Ref.update(documentIds, HashMap.set(indexName, HashSet.fromIterable(ids))),
    );
    const addDocumentIds = Effect.fn("meilisearch.test.addDocumentIds")(
      (indexName: MeiliIndexName, ids: ReadonlyArray<string>) =>
        Ref.update(documentIds, HashMap.modify(indexName, HashSet.union(ids))),
    );
    const removeDocumentIds = Effect.fn("meilisearch.test.removeDocumentIds")(
      (indexName: MeiliIndexName, ids: ReadonlyArray<string>) =>
        Ref.update(documentIds, HashMap.modify(indexName, HashSet.difference(ids))),
    );

    const fixture = {
      getMembers: Effect.succeed(members),
      getCircles: Effect.succeed(circles),
      getPosts: Effect.succeed(posts),
      getComments: Effect.succeed(comments),
      getDecisions: Effect.succeed(decisions),
      getWaitedTaskUids: Effect.succeed(waitedTaskUids),
      getWaitedTaskTimeouts: Effect.succeed(waitedTaskTimeouts),
      getDocumentIds,
      setDocumentIds,
    } satisfies Context.Tag.Service<MeilisearchTest>;

    return {
      fixture,
      addDocumentIds,
      getDocumentIds,
      removeDocumentIds,
    } satisfies MeilisearchTestStateService;
  }),
);

const MeilisearchTestLive = Layer.effect(
  MeilisearchTest,
  Effect.gen(function* () {
    const state = yield* MeilisearchTestState;

    return state.fixture;
  }),
);

const MeilisearchTestService = Layer.effect(
  MeilisearchService,
  Effect.gen(function* () {
    const state = yield* MeilisearchTestState;
    const meili = state.fixture;
    return {
      _tag: "@reintersect/backend/meilisearch/MeilisearchService" as const,
      federatedSearch: <Document extends RecordAny>(_params: FederatedMultiSearchParams) =>
        Effect.succeed({
          hits: [] as Hit<Document>[],
          estimatedTotalHits: 0,
          limit: 0,
          offset: 0,
          processingTimeMs: 0,
          query: "",
        }),
      getKeys: Effect.fn("meilisearch.getKeys.test")(function* (_params: KeysQuery) {
        return yield* Effect.succeed({
          results: [] as Key[],
          offset: 0,
          limit: 20,
          total: 0,
        } as KeysResults);
      }),
      waitForTask: Effect.fn("meilisearch.waitForTask.test")(function* (
        taskUid: number,
        timeout?: Duration.DurationInput,
      ) {
        const waitedTaskUids = yield* meili.getWaitedTaskUids;
        const waitedTaskTimeouts = yield* meili.getWaitedTaskTimeouts;
        waitedTaskUids.push(taskUid);
        waitedTaskTimeouts.push(timeout);
        return undefined;
      }),
      members: createMeilisearchTestIndexEffects({
        getDocs: meili.getMembers,
        indexName: "members",
        state,
      }),
      circles: createMeilisearchTestIndexEffects({
        getDocs: meili.getCircles,
        indexName: "circles",
        state,
      }),
      posts: createMeilisearchTestIndexEffects({
        getDocs: meili.getPosts,
        indexName: "posts",
        state,
      }),
      comments: createMeilisearchTestIndexEffects({
        getDocs: meili.getComments,
        indexName: "comments",
        state,
      }),
      decisions: createMeilisearchTestIndexEffects({
        getDocs: meili.getDecisions,
        indexName: "decisions",
        state,
      }),
    };
  }),
);

export const MeilisearchTestLayer = Layer.mergeAll(
  MeilisearchTestLive,
  MeilisearchTestService,
).pipe(Layer.provide(MeilisearchTestStateLive));
