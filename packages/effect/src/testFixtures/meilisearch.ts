import type {
  FederatedMultiSearchParams,
  Hit,
  Key,
  KeysQuery,
  KeysResults,
  MultiSearchParams,
  MultiSearchQuery,
  RecordAny,
  SearchSimilarDocumentsParams,
} from "meilisearch";
import type {
  AgentConversationsIndexDocument,
  AgentMessagesIndexDocument,
  AppObjectsIndexDocument,
  AssetPartsIndexDocument,
  AssetsIndexDocument,
  CallsIndexDocument,
  CirclesIndexDocument,
  CommentsIndexDocument,
  ConnectorToolsIndexDocument,
  DecisionsIndexDocument,
  DirectMessagesIndexDocument,
  EntitiesIndexDocument,
  ImportedMessagesIndexDocument,
  LinksIndexDocument,
  MeiliIndexName,
  MeiliStoryDocument,
  MembersIndexDocument,
  MemoriesIndexDocument,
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
import { MeilisearchService } from "#services/meilisearch";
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
    getMemories: Effect.Effect<MeilisearchTestIndexDocuments<MemoriesIndexDocument>>;
    getEntities: Effect.Effect<MeilisearchTestIndexDocuments<EntitiesIndexDocument>>;
    getAssets: Effect.Effect<MeilisearchTestIndexDocuments<AssetsIndexDocument>>;
    getAssetParts: Effect.Effect<MeilisearchTestIndexDocuments<AssetPartsIndexDocument>>;
    getAgentMessages: Effect.Effect<MeilisearchTestIndexDocuments<AgentMessagesIndexDocument>>;
    getAgentConversations: Effect.Effect<
      MeilisearchTestIndexDocuments<AgentConversationsIndexDocument>
    >;
    getLinks: Effect.Effect<MeilisearchTestIndexDocuments<LinksIndexDocument>>;
    getImportedMessages: Effect.Effect<
      MeilisearchTestIndexDocuments<ImportedMessagesIndexDocument>
    >;
    getCalls: Effect.Effect<MeilisearchTestIndexDocuments<CallsIndexDocument>>;
    getDirectMessages: Effect.Effect<MeilisearchTestIndexDocuments<DirectMessagesIndexDocument>>;
    getAppObjects: Effect.Effect<MeilisearchTestIndexDocuments<AppObjectsIndexDocument>>;
    getConnectorTools: Effect.Effect<MeilisearchTestIndexDocuments<ConnectorToolsIndexDocument>>;
    getStories: Effect.Effect<MeilisearchTestIndexDocuments<MeiliStoryDocument>>;
    getWaitedTaskUids: Effect.Effect<number[]>;
    getWaitedTaskTimeouts: Effect.Effect<Array<Duration.DurationInput | undefined>>;
    getDocumentIds: (indexName: MeiliIndexName) => Effect.Effect<ReadonlyArray<string>>;
    setDocumentIds: (
      indexName: MeiliIndexName,
      documentIds: ReadonlyArray<string>,
    ) => Effect.Effect<void>;
    getSearchRequests: Effect.Effect<ReadonlyArray<MultiSearchQuery>>;
    getSimilarRequests: Effect.Effect<ReadonlyArray<SearchSimilarDocumentsParams>>;
    setSimilarResponse: (hits: ReadonlyArray<RecordAny>) => Effect.Effect<void>;
    setSearchResponses: (responses: ReadonlyArray<ReadonlyArray<RecordAny>>) => Effect.Effect<void>;
    getEntitySearchRequests: Effect.Effect<ReadonlyArray<MultiSearchQuery>>;
    setEntitySearchResponses: (
      responses: ReadonlyArray<ReadonlyArray<RecordAny>>,
    ) => Effect.Effect<void>;
  }
>() {}

interface MeilisearchTestStateService extends MeilisearchTestDocumentIdsState {
  readonly fixture: Context.Tag.Service<MeilisearchTest>;
  readonly recordSearchRequests: (queries: ReadonlyArray<MultiSearchQuery>) => Effect.Effect<void>;
  readonly getSearchResponses: Effect.Effect<ReadonlyArray<ReadonlyArray<RecordAny>>>;
  readonly recordEntitySearchRequests: (
    queries: ReadonlyArray<MultiSearchQuery>,
  ) => Effect.Effect<void>;
  readonly getEntitySearchResponses: Effect.Effect<ReadonlyArray<ReadonlyArray<RecordAny>>>;
  readonly recordSimilarRequest: (params: SearchSimilarDocumentsParams) => Effect.Effect<void>;
  readonly getSimilarResponse: Effect.Effect<ReadonlyArray<RecordAny>>;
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
    const memories = createMeilisearchTestIndexDocuments<MemoriesIndexDocument>();
    const entities = createMeilisearchTestIndexDocuments<EntitiesIndexDocument>();
    const assets = createMeilisearchTestIndexDocuments<AssetsIndexDocument>();
    const assetParts = createMeilisearchTestIndexDocuments<AssetPartsIndexDocument>();
    const agentMessages = createMeilisearchTestIndexDocuments<AgentMessagesIndexDocument>();
    const agentConversations =
      createMeilisearchTestIndexDocuments<AgentConversationsIndexDocument>();
    const links = createMeilisearchTestIndexDocuments<LinksIndexDocument>();
    const importedMessages = createMeilisearchTestIndexDocuments<ImportedMessagesIndexDocument>();
    const calls = createMeilisearchTestIndexDocuments<CallsIndexDocument>();
    const directMessages = createMeilisearchTestIndexDocuments<DirectMessagesIndexDocument>();
    const appObjects = createMeilisearchTestIndexDocuments<AppObjectsIndexDocument>();
    const connectorTools = createMeilisearchTestIndexDocuments<ConnectorToolsIndexDocument>();
    const stories = createMeilisearchTestIndexDocuments<MeiliStoryDocument>();
    const waitedTaskUids: number[] = [];
    const waitedTaskTimeouts: Array<Duration.DurationInput | undefined> = [];
    const documentIds = yield* Ref.make(
      HashMap.make(
        emptyDocumentIdsEntry("members"),
        emptyDocumentIdsEntry("circles"),
        emptyDocumentIdsEntry("posts"),
        emptyDocumentIdsEntry("comments"),
        emptyDocumentIdsEntry("decisions"),
        emptyDocumentIdsEntry("memories"),
        emptyDocumentIdsEntry("entities"),
        emptyDocumentIdsEntry("assets"),
        emptyDocumentIdsEntry("assetParts"),
        emptyDocumentIdsEntry("agentMessages"),
        emptyDocumentIdsEntry("agentConversations"),
        emptyDocumentIdsEntry("links"),
        emptyDocumentIdsEntry("importedMessages"),
        emptyDocumentIdsEntry("calls"),
        emptyDocumentIdsEntry("directMessages"),
        emptyDocumentIdsEntry("appObjects"),
        emptyDocumentIdsEntry("connectorTools"),
        emptyDocumentIdsEntry("stories"),
      ),
    );
    const searchRequests = yield* Ref.make<ReadonlyArray<MultiSearchQuery>>([]);
    const searchResponses = yield* Ref.make<ReadonlyArray<ReadonlyArray<RecordAny>>>([]);
    const entitySearchRequests = yield* Ref.make<ReadonlyArray<MultiSearchQuery>>([]);
    const entitySearchResponses = yield* Ref.make<ReadonlyArray<ReadonlyArray<RecordAny>>>([]);
    const similarRequests = yield* Ref.make<ReadonlyArray<SearchSimilarDocumentsParams>>([]);
    const similarResponse = yield* Ref.make<ReadonlyArray<RecordAny>>([]);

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
    const recordSearchRequests = Effect.fn("meilisearch.test.recordSearchRequests")(
      (queries: ReadonlyArray<MultiSearchQuery>) =>
        Ref.update(searchRequests, EffectArray.appendAll(queries)),
    );
    const recordEntitySearchRequests = Effect.fn("meilisearch.test.recordEntitySearchRequests")(
      (queries: ReadonlyArray<MultiSearchQuery>) =>
        Ref.update(entitySearchRequests, EffectArray.appendAll(queries)),
    );
    const recordSimilarRequest = Effect.fn("meilisearch.test.recordSimilarRequest")(
      (params: SearchSimilarDocumentsParams) =>
        Ref.update(similarRequests, EffectArray.append(params)),
    );

    const fixture = {
      getMembers: Effect.succeed(members),
      getCircles: Effect.succeed(circles),
      getPosts: Effect.succeed(posts),
      getComments: Effect.succeed(comments),
      getDecisions: Effect.succeed(decisions),
      getMemories: Effect.succeed(memories),
      getEntities: Effect.succeed(entities),
      getAssets: Effect.succeed(assets),
      getAssetParts: Effect.succeed(assetParts),
      getAgentMessages: Effect.succeed(agentMessages),
      getAgentConversations: Effect.succeed(agentConversations),
      getLinks: Effect.succeed(links),
      getImportedMessages: Effect.succeed(importedMessages),
      getCalls: Effect.succeed(calls),
      getDirectMessages: Effect.succeed(directMessages),
      getAppObjects: Effect.succeed(appObjects),
      getConnectorTools: Effect.succeed(connectorTools),
      getStories: Effect.succeed(stories),
      getWaitedTaskUids: Effect.succeed(waitedTaskUids),
      getWaitedTaskTimeouts: Effect.succeed(waitedTaskTimeouts),
      getDocumentIds,
      setDocumentIds,
      getSearchRequests: Ref.get(searchRequests),
      setSearchResponses: (responses: ReadonlyArray<ReadonlyArray<RecordAny>>) =>
        Ref.set(searchResponses, responses),
      getEntitySearchRequests: Ref.get(entitySearchRequests),
      setEntitySearchResponses: (responses: ReadonlyArray<ReadonlyArray<RecordAny>>) =>
        Ref.set(entitySearchResponses, responses),
      getSimilarRequests: Ref.get(similarRequests),
      setSimilarResponse: (hits: ReadonlyArray<RecordAny>) => Ref.set(similarResponse, hits),
    } satisfies Context.Tag.Service<MeilisearchTest>;

    return {
      fixture,
      addDocumentIds,
      getDocumentIds,
      removeDocumentIds,
      recordSearchRequests,
      getSearchResponses: Ref.get(searchResponses),
      recordEntitySearchRequests,
      getEntitySearchResponses: Ref.get(entitySearchResponses),
      recordSimilarRequest,
      getSimilarResponse: Ref.get(similarResponse),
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
      multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
        Effect.gen(function* () {
          const [otherQueries, entityQueries] = EffectArray.partition(
            params.queries,
            (query) => query.indexUid === "entities",
          );

          yield* state.recordSearchRequests(otherQueries);
          yield* state.recordEntitySearchRequests(entityQueries);

          const responses = yield* state.getSearchResponses;
          const entityResponses = yield* state.getEntitySearchResponses;
          const hitsFor = (queue: ReadonlyArray<ReadonlyArray<RecordAny>>, index: number) =>
            pipe(
              EffectArray.get(queue, index),
              Option.getOrElse(() => EffectArray.empty<RecordAny>()),
            ) as Hit<Document>[];
          const resultOf = (query: MultiSearchQuery, hits: Hit<Document>[]) => ({
            indexUid: query.indexUid,
            hits,
            processingTimeMs: 0,
            query: query.q ?? "",
          });

          return {
            results: [
              ...otherQueries.map((query, index) => resultOf(query, hitsFor(responses, index))),
              ...entityQueries.map((query, index) =>
                resultOf(query, hitsFor(entityResponses, index)),
              ),
            ],
          };
        }),
      similarPosts: (params: SearchSimilarDocumentsParams) =>
        Effect.gen(function* () {
          yield* state.recordSimilarRequest(params);

          const hits = yield* state.getSimilarResponse;

          return {
            hits: hits as Hit<PostsIndexDocument>[],
            estimatedTotalHits: hits.length,
            limit: params.limit ?? 0,
            offset: params.offset ?? 0,
            processingTimeMs: 0,
            query: "",
          };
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
      memories: createMeilisearchTestIndexEffects({
        getDocs: meili.getMemories,
        indexName: "memories",
        state,
      }),
      entities: createMeilisearchTestIndexEffects({
        getDocs: meili.getEntities,
        indexName: "entities",
        state,
      }),
      assets: createMeilisearchTestIndexEffects({
        getDocs: meili.getAssets,
        indexName: "assets",
        state,
      }),
      assetParts: createMeilisearchTestIndexEffects({
        getDocs: meili.getAssetParts,
        indexName: "assetParts",
        state,
      }),
      agentMessages: createMeilisearchTestIndexEffects({
        getDocs: meili.getAgentMessages,
        indexName: "agentMessages",
        state,
      }),
      agentConversations: createMeilisearchTestIndexEffects({
        getDocs: meili.getAgentConversations,
        indexName: "agentConversations",
        state,
      }),
      links: createMeilisearchTestIndexEffects({
        getDocs: meili.getLinks,
        indexName: "links",
        state,
      }),
      importedMessages: createMeilisearchTestIndexEffects({
        getDocs: meili.getImportedMessages,
        indexName: "importedMessages",
        state,
      }),
      calls: createMeilisearchTestIndexEffects({
        getDocs: meili.getCalls,
        indexName: "calls",
        state,
      }),
      directMessages: createMeilisearchTestIndexEffects({
        getDocs: meili.getDirectMessages,
        indexName: "directMessages",
        state,
      }),
      appObjects: createMeilisearchTestIndexEffects({
        getDocs: meili.getAppObjects,
        indexName: "appObjects",
        state,
      }),
      connectorTools: createMeilisearchTestIndexEffects({
        getDocs: meili.getConnectorTools,
        indexName: "connectorTools",
        state,
      }),
      stories: createMeilisearchTestIndexEffects({
        getDocs: meili.getStories,
        indexName: "stories",
        state,
      }),
    };
  }),
);

export const MeilisearchTestLayer = Layer.mergeAll(
  MeilisearchTestLive,
  MeilisearchTestService,
).pipe(Layer.provide(MeilisearchTestStateLive));
