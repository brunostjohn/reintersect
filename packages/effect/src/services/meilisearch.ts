import type {
  FederatedMultiSearchParams,
  MultiSearchParams,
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
  MembersIndexDocument,
  MemoriesIndexDocument,
  PostsIndexDocument,
} from "#types/index";
import { Config, Duration, Effect, Option, Redacted, Schedule } from "effect";
import { type KeysQuery, Meilisearch, type Task } from "meilisearch";
import {
  MeilisearchError,
  MeilisearchGetKeysCause,
  MeilisearchSearchCause,
  MeilisearchWaitForTaskCause,
} from "#errors/index";
import { createMeilisearchIndexEffects } from "./meilisearchIndex";

export {
  createMeilisearchIndexEffects,
  type MeilisearchIndexEffects,
} from "./meilisearchIndex";

const MEILISEARCH_TASK_WAIT_TIMEOUT = Duration.minutes(1);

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
      const decisionsIndex = meilisearch.index<DecisionsIndexDocument>("decisions");
      const memoriesIndex = meilisearch.index<MemoriesIndexDocument>("memories");
      const entitiesIndex = meilisearch.index<EntitiesIndexDocument>("entities");
      const assetsIndex = meilisearch.index<AssetsIndexDocument>("assets");
      const assetPartsIndex = meilisearch.index<AssetPartsIndexDocument>("assetParts");
      const agentMessagesIndex = meilisearch.index<AgentMessagesIndexDocument>("agentMessages");
      const agentConversationsIndex =
        meilisearch.index<AgentConversationsIndexDocument>("agentConversations");
      const linksIndex = meilisearch.index<LinksIndexDocument>("links");
      const importedMessagesIndex =
        meilisearch.index<ImportedMessagesIndexDocument>("importedMessages");
      const callsIndex = meilisearch.index<CallsIndexDocument>("calls");
      const directMessagesIndex = meilisearch.index<DirectMessagesIndexDocument>("directMessages");
      const appObjectsIndex = meilisearch.index<AppObjectsIndexDocument>("appObjects");
      const connectorToolsIndex = meilisearch.index<ConnectorToolsIndexDocument>("connectorTools");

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
      const decisionsIndexEffects = createMeilisearchIndexEffects<DecisionsIndexDocument>(
        decisionsIndex,
        "decisions",
      );
      const memoriesIndexEffects = createMeilisearchIndexEffects<MemoriesIndexDocument>(
        memoriesIndex,
        "memories",
      );
      const entitiesIndexEffects = createMeilisearchIndexEffects<EntitiesIndexDocument>(
        entitiesIndex,
        "entities",
      );
      const assetsIndexEffects = createMeilisearchIndexEffects<AssetsIndexDocument>(
        assetsIndex,
        "assets",
      );
      const assetPartsIndexEffects = createMeilisearchIndexEffects<AssetPartsIndexDocument>(
        assetPartsIndex,
        "assetParts",
      );
      const agentMessagesIndexEffects = createMeilisearchIndexEffects<AgentMessagesIndexDocument>(
        agentMessagesIndex,
        "agentMessages",
      );
      const agentConversationsIndexEffects =
        createMeilisearchIndexEffects<AgentConversationsIndexDocument>(
          agentConversationsIndex,
          "agentConversations",
        );
      const linksIndexEffects = createMeilisearchIndexEffects<LinksIndexDocument>(
        linksIndex,
        "links",
      );
      const importedMessagesIndexEffects =
        createMeilisearchIndexEffects<ImportedMessagesIndexDocument>(
          importedMessagesIndex,
          "importedMessages",
        );
      const callsIndexEffects = createMeilisearchIndexEffects<CallsIndexDocument>(
        callsIndex,
        "calls",
      );
      const directMessagesIndexEffects = createMeilisearchIndexEffects<DirectMessagesIndexDocument>(
        directMessagesIndex,
        "directMessages",
      );
      const appObjectsIndexEffects = createMeilisearchIndexEffects<AppObjectsIndexDocument>(
        appObjectsIndex,
        "appObjects",
      );
      const connectorToolsIndexEffects = createMeilisearchIndexEffects<ConnectorToolsIndexDocument>(
        connectorToolsIndex,
        "connectorTools",
      );
      return {
        federatedSearch: <Document extends RecordAny>(params: FederatedMultiSearchParams) =>
          Effect.tryPromise({
            try: (signal) =>
              meilisearch.multiSearch<FederatedMultiSearchParams, Document>(params, { signal }),
            catch: (error) =>
              new MeilisearchError({
                cause: new MeilisearchSearchCause({
                  originalError: Option.some(error),
                  message: "Failed to search Meilisearch indexes",
                }),
              }),
          }).pipe(Effect.withSpan("meilisearch.federatedSearch")),
        multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
          Effect.tryPromise({
            try: (signal) =>
              meilisearch.multiSearch<MultiSearchParams, Document>(params, { signal }),
            catch: (error) =>
              new MeilisearchError({
                cause: new MeilisearchSearchCause({
                  originalError: Option.some(error),
                  message: "Failed to search Meilisearch indexes",
                }),
              }),
          }).pipe(Effect.withSpan("meilisearch.multiSearch")),
        similarPosts: (params: SearchSimilarDocumentsParams) =>
          Effect.tryPromise({
            try: async () => await postsIndex.searchSimilarDocuments<PostsIndexDocument>(params),
            catch: (error) =>
              new MeilisearchError({
                cause: new MeilisearchSearchCause({
                  originalError: Option.some(error),
                  message: "Failed to search similar posts in Meilisearch",
                }),
              }),
          }).pipe(Effect.withSpan("meilisearch.similarPosts")),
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
        waitForTask: Effect.fn("meilisearch.waitForTask")(function* (
          taskUid: number,
          timeout: Duration.DurationInput = MEILISEARCH_TASK_WAIT_TIMEOUT,
        ) {
          const getTask = Effect.tryPromise({
            try: (signal) => meilisearch.tasks.getTask(taskUid, { signal }),
            catch: (error) =>
              new MeilisearchError({
                cause: new MeilisearchWaitForTaskCause({
                  errorCode: Option.none(),
                  originalError: Option.some(error),
                  message: `Failed to wait for Meilisearch task ${taskUid}`,
                  taskStatus: Option.none(),
                  taskUid,
                }),
              }),
          });

          const task = yield* getTask.pipe(
            Effect.repeat({
              schedule: Schedule.identity<Task>().pipe(Schedule.addDelay(() => "100 millis")),
              until: (currentTask) =>
                currentTask.status !== "enqueued" && currentTask.status !== "processing",
            }),
            Effect.timeout(timeout),
            Effect.catchTag(
              "TimeoutException",
              (error) =>
                new MeilisearchError({
                  cause: new MeilisearchWaitForTaskCause({
                    errorCode: Option.none(),
                    originalError: Option.some(error),
                    message: `Timed out waiting for Meilisearch task ${taskUid}`,
                    taskStatus: Option.none(),
                    taskUid,
                  }),
                }),
            ),
          );

          if (task.status !== "succeeded") {
            return yield* new MeilisearchError({
              cause: new MeilisearchWaitForTaskCause({
                errorCode: Option.fromNullable(task.error?.code),
                originalError: Option.none(),
                message: `Meilisearch task ${taskUid} finished with status ${task.status}`,
                taskStatus: Option.some(task.status),
                taskUid,
              }),
            });
          }
        }),
        members: membersIndexEffects,
        circles: circlesIndexEffects,
        posts: postsIndexEffects,
        comments: commentsIndexEffects,
        decisions: decisionsIndexEffects,
        memories: memoriesIndexEffects,
        entities: entitiesIndexEffects,
        assets: assetsIndexEffects,
        assetParts: assetPartsIndexEffects,
        agentMessages: agentMessagesIndexEffects,
        agentConversations: agentConversationsIndexEffects,
        links: linksIndexEffects,
        importedMessages: importedMessagesIndexEffects,
        calls: callsIndexEffects,
        directMessages: directMessagesIndexEffects,
        appObjects: appObjectsIndexEffects,
        connectorTools: connectorToolsIndexEffects,
      };
    }),
  },
) {}
