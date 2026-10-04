import type {
  CircleProposalDraft,
  DraftEscalationSchema,
  DraftNamingSchema,
  FeatureSet,
  GroupingInput,
  Partition,
  SimilarityGraph,
} from "@reintersect/chat-import/grouping";
import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import type { GroupingStageStubs } from "#evals/slack/grouping/types";
import type { GeneratedWorkspace } from "#evals/slack/workspace/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient } from "@effect/platform";
import {
  channelsMovedToGeneral,
  coreCommunityMinSize,
  namingCommunities,
  tokenizeChannelName,
} from "@reintersect/chat-import/grouping";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { Array, Clock, Effect, Layer, Option } from "effect";
import { CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS } from "#chatImport/grouping/config";
import { encodeDraftMap, restoreMap, runMapStage } from "#chatImport/grouping/map";
import { runNamingStage } from "#chatImport/grouping/naming";

export const OFFLINE_NAMING_MODEL = "offline-stub";

const OFFLINE_EMOJI = "💬";

const refusingHttpClient = HttpClient.make((_request, url) =>
  Effect.dieMessage(`The offline Slack grouping eval refused a model request to ${url.pathname}`),
);

export const OfflineGroupingLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({}).pipe(
    Layer.provide(Layer.succeed(HttpClient.HttpClient, refusingHttpClient)),
  ),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: false,
      systemOne: () => Effect.dieMessage("The offline Slack grouping eval refused a Jev request"),
    }),
  ),
);

export const OFFLINE_STUBS: GroupingStageStubs = { naming: true, escalation: true };

export const OFFLINE_ESCALATION = {
  classifier: "llm",
  answers: [],
  costUsd: 0,
} satisfies typeof DraftEscalationSchema.Type;

interface OfflineNamingOptions {
  readonly featureSet: FeatureSet;
  readonly graph: SimilarityGraph;
  readonly partition: Partition;
}

const circleNameOf = (channelName: string) =>
  Array.match(tokenizeChannelName(channelName).tokens, {
    onEmpty: () => channelName,
    onNonEmpty: Array.join(" "),
  });

export const offlineNaming = ({ featureSet, graph, partition }: OfflineNamingOptions) => {
  const communities = namingCommunities({
    partition,
    features: featureSet.features,
    graph,
    minSize: coreCommunityMinSize(graph),
    companyWide: channelsMovedToGeneral(featureSet),
  });

  return {
    circles: Array.filterMap(communities, ({ communityId, channels }) =>
      Option.map(Array.head(channels), (first) => ({
        communityId,
        name: circleNameOf(first.name),
        emoji: OFFLINE_EMOJI,
        description: `Channels around ${first.name}`,
        kind: "team" as const,
        coherent: true,
      })),
    ),
    review: { merges: [], renames: [] },
    model: OFFLINE_NAMING_MODEL,
    costUsd: 0,
  } satisfies typeof DraftNamingSchema.Type;
};

interface MapReuseOptions {
  readonly input: GroupingInput;
  readonly draft: Option.Option<CircleProposalDraft>;
}

export const isMapReusable = ({ input, draft }: MapReuseOptions) =>
  Option.exists(
    Option.flatMap(draft, (saved) => Option.fromNullable(saved.map)),
    (draftMap) => Option.isSome(restoreMap({ input, draftMap })),
  );

interface StubbedDraftOptions {
  readonly importId: string;
  readonly request: number;
  readonly workspace: GeneratedWorkspace;
  readonly config: ChatImportGroupingConfig;
  readonly embeddings: boolean;
  readonly stubs: GroupingStageStubs;
}

export const stubbedDraft = Effect.fn("evals.slack.grouping.stubbedDraft")(function* ({
  importId,
  request,
  workspace: { input, workspaceName },
  config,
  embeddings,
  stubs,
}: StubbedDraftOptions) {
  const startedAt = yield* Clock.currentTimeMillis;

  const mapped = yield* runMapStage({
    importId,
    input,
    embeddingModel: Option.liftPredicate(config.embeddingModel, () => embeddings),
    dimensions: CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS,
  });
  const mappedAt = yield* Clock.currentTimeMillis;

  const naming = yield* Effect.if(stubs.naming, {
    onTrue: () => Effect.succeed(offlineNaming(mapped)),
    onFalse: () =>
      runNamingStage({
        importId,
        model: config.namingModel,
        providerOrder: Option.getOrUndefined(config.namingProviderOrder),
        allowFallbacks: config.allowProviderFallbacks,
        reasoningEffort: Option.getOrUndefined(config.namingReasoningEffort),
        workspaceName,
        ...mapped,
        minSize: coreCommunityMinSize(mapped.graph),
      }),
  });
  const namedAt = yield* Clock.currentTimeMillis;

  return {
    draft: {
      version: 1,
      request,
      map: encodeDraftMap(mapped),
      naming,
      escalation: stubs.escalation ? OFFLINE_ESCALATION : undefined,
    } satisfies CircleProposalDraft,
    timingsMs: { map: mappedAt - startedAt, naming: namedAt - mappedAt },
  };
});
