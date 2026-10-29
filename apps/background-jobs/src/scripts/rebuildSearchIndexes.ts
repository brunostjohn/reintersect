import type { KeyValueStore } from "@effect/platform";
import type { PrismaError } from "@reintersect/database/effect";
import type { MeilisearchError, S3Error } from "@reintersect/effect/errors";
import type { ParseError } from "effect/ParseResult";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";
import type { SearchSyncScheduler } from "#services/searchSync";
import type { WebPageSummaryScheduler } from "#services/webPageSummaryScheduling";
import { FetchHttpClient } from "@effect/platform";
import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import {
  LivePrismaLayer,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  RedisKeyValueStoreLayer,
  S3Service,
  WebPages,
} from "@reintersect/effect/services";
import { Clock, Console, Effect, Layer, Logger, MutableRef, Option, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  ReindexAgentConversationsInMeilisearch,
  ReindexAgentMessagesInMeilisearch,
  ReindexAppObjectsInMeilisearch,
  ReindexAssetsInMeilisearch,
  ReindexCallsInMeilisearch,
  ReindexCirclesInMeilisearch,
  ReindexCommentsInMeilisearch,
  ReindexDecisionsInMeilisearch,
  ReindexDirectMessagesInMeilisearch,
  ReindexEntitiesInMeilisearch,
  ReindexImportedMessagesInMeilisearch,
  ReindexLinksInMeilisearch,
  ReindexMembersInMeilisearch,
  ReindexMemoriesInMeilisearch,
  ReindexPostsInMeilisearch,
  ReindexStoriesInMeilisearch,
} from "#jobs/meilisearch/index";
import { DocumentSummarySchedulerLive } from "#services/documentSummaryScheduler";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { WebPageSummarySchedulerLive } from "#services/webPageSummaryScheduler";
import { StoryCollabClient } from "#stories/collab/client";

const MILLISECONDS_PER_SECOND = 1000;

interface IndexRebuild {
  readonly index: string;
  readonly run: Effect.Effect<
    void,
    AddJobError | GetQueueError | MeilisearchError | ParseError | PrismaError | S3Error,
    | DocumentSummaryScheduler
    | KeyValueStore.KeyValueStore
    | MeilisearchService
    | PosthogService
    | PrismaService
    | S3Service
    | SearchSyncScheduler
    | StoryCollabClient
    | WebPageSummaryScheduler
    | WebPages
  >;
}

const REBUILDS: ReadonlyArray<IndexRebuild> = [
  { index: "members", run: ReindexMembersInMeilisearch.run({}, Option.none()) },
  { index: "circles", run: ReindexCirclesInMeilisearch.run({}, Option.none()) },
  { index: "posts", run: ReindexPostsInMeilisearch.run({}, Option.none()) },
  { index: "comments", run: ReindexCommentsInMeilisearch.run({}, Option.none()) },
  { index: "decisions", run: ReindexDecisionsInMeilisearch.run({}, Option.none()) },
  { index: "memories", run: ReindexMemoriesInMeilisearch.run({}, Option.none()) },
  { index: "entities", run: ReindexEntitiesInMeilisearch.run({}, Option.none()) },
  { index: "agentMessages", run: ReindexAgentMessagesInMeilisearch.run({}, Option.none()) },
  {
    index: "agentConversations",
    run: ReindexAgentConversationsInMeilisearch.run({}, Option.none()),
  },
  { index: "assets and assetParts", run: ReindexAssetsInMeilisearch.run({}, Option.none()) },
  { index: "links", run: ReindexLinksInMeilisearch.run({}, Option.none()) },
  { index: "importedMessages", run: ReindexImportedMessagesInMeilisearch.run({}, Option.none()) },
  { index: "calls", run: ReindexCallsInMeilisearch.run({}, Option.none()) },
  {
    index: "directMessages",
    run: ReindexDirectMessagesInMeilisearch.run({}, Option.none()),
  },
  { index: "appObjects", run: ReindexAppObjectsInMeilisearch.run({}, Option.none()) },
  { index: "stories", run: ReindexStoriesInMeilisearch.run({}, Option.none()) },
];

const IndexedPageLog = Schema.Tuple(
  Schema.Literal("Indexed Meilisearch page"),
  Schema.Struct({
    index: Schema.String,
    indexedCount: Schema.Number,
    skippedCount: Schema.Number,
  }),
);

const CompletedIndexLog = Schema.Tuple(
  Schema.Literal("Completed Meilisearch full reindex"),
  Schema.Struct({
    durationMs: Schema.Number,
    index: Schema.String,
    indexedCount: Schema.Number,
    orphansRemovedCount: Schema.Number,
  }),
);

const totalIndexedCount = MutableRef.make(0);

const elapsedSeconds = (milliseconds: number) =>
  (milliseconds / MILLISECONDS_PER_SECOND).toFixed(1);

const pageLine = (message: unknown) =>
  Schema.decodeUnknownOption(IndexedPageLog)(message).pipe(
    Option.map(
      ([, page]) => `${page.index}: ${page.indexedCount} documents (${page.skippedCount} skipped)`,
    ),
  );

const completionLine = (message: unknown) =>
  Schema.decodeUnknownOption(CompletedIndexLog)(message).pipe(
    Option.map(([, summary]) => {
      MutableRef.update(totalIndexedCount, (total) => total + summary.indexedCount);

      return `${summary.index}: done, ${summary.indexedCount} documents, ${summary.orphansRemovedCount} orphans removed, ${elapsedSeconds(summary.durationMs)}s`;
    }),
  );

const progressLogger = Logger.make(({ message }) =>
  Option.match(pageLine(message).pipe(Option.orElse(() => completionLine(message))), {
    onNone: () => undefined,
    onSome: (line) => {
      console.log(line);
    },
  }),
);

const PrismaLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

const RebuildLive = Layer.mergeAll(
  PrismaLive,
  WebPages.Default.pipe(Layer.provide(PrismaLive)),
  MeilisearchService.Default,
  PosthogService.Default,
  S3Service.Default,
  StoryCollabClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisClientService.Default)),
  Layer.mergeAll(
    SearchSyncSchedulerLive,
    DocumentSummarySchedulerLive,
    WebPageSummarySchedulerLive,
  ).pipe(Layer.provide(Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default))),
  Logger.replace(Logger.prettyLoggerDefault, progressLogger),
);

const rebuildSearchIndexes = Effect.gen(function* () {
  const startedAt = yield* Clock.currentTimeMillis;

  yield* Effect.forEach(
    REBUILDS,
    ({ index, run }, position) =>
      Console.log(`[${position + 1}/${REBUILDS.length}] ${index}`).pipe(Effect.zipRight(run)),
    { discard: true },
  );

  const completedAt = yield* Clock.currentTimeMillis;

  yield* Console.log(
    `Total: ${MutableRef.get(totalIndexedCount)} documents in ${elapsedSeconds(completedAt - startedAt)}s`,
  );
});

rebuildSearchIndexes.pipe(Effect.provide(RebuildLive), Effect.scoped, BunRuntime.runMain);
