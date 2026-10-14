import type {
  CircleProposalDraft,
  GroupingCaps,
  GroupingInput,
  GroupingThresholds,
} from "@reintersect/chat-import/grouping";
import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import {
  applyReview,
  assembleProposal,
  coreCommunityMinSize,
  DEFAULT_GROUPING_THRESHOLDS,
  propagateLabels,
  selectCoreSeeds,
} from "@reintersect/chat-import/grouping";
import { Array, Clock, Effect, HashSet, Number, Option, pipe } from "effect";
import { CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS } from "#chatImport/grouping/config";
import { runEscalation } from "#chatImport/grouping/escalation";
import { encodeDraftMap, restoreMap, runMapStage } from "#chatImport/grouping/map";
import { runNamingStage } from "#chatImport/grouping/naming";
import { isolateSharedChannels, sharedCandidates } from "#chatImport/grouping/sharedChannels";

type DraftStages = Omit<CircleProposalDraft, "version" | "request">;

interface ReusableStagesOptions {
  readonly input: GroupingInput;
  readonly request: number;
  readonly draft: Option.Option<CircleProposalDraft>;
}

const reusableStages = ({ input, request, draft }: ReusableStagesOptions) => {
  const current = Option.filter(draft, (saved) => saved.request === request);
  const map = pipe(
    current,
    Option.flatMap((saved) => Option.fromNullable(saved.map)),
    Option.flatMap((draftMap) =>
      Option.map(restoreMap({ input, draftMap }), (restored) => ({ ...restored, draftMap })),
    ),
  );
  const naming = Option.zipRight(
    map,
    Option.flatMap(current, (saved) => Option.fromNullable(saved.naming)),
  );
  const escalation = Option.zipRight(
    naming,
    Option.flatMap(current, (saved) => Option.fromNullable(saved.escalation)),
  );

  return { map, naming, escalation };
};

export interface RunGroupingPipelineOptions<E, R> {
  readonly importId: string;
  readonly workspaceName: string;
  readonly request: number;
  readonly input: GroupingInput;
  readonly draft: Option.Option<CircleProposalDraft>;
  readonly saveDraft: (draft: CircleProposalDraft) => Effect.Effect<void, E, R>;
  readonly config: ChatImportGroupingConfig;
  readonly caps: GroupingCaps;
  readonly thresholds?: GroupingThresholds;
  readonly embeddings?: boolean;
  readonly sharedChannelIds?: ReadonlyArray<string>;
  readonly conversationChannelIds?: ReadonlyArray<string>;
}

export const runGroupingPipeline = Effect.fn("chatImport.grouping.pipeline")(function* <E, R>({
  importId,
  workspaceName,
  request,
  input,
  draft,
  saveDraft,
  config,
  caps,
  thresholds = DEFAULT_GROUPING_THRESHOLDS,
  embeddings = true,
  sharedChannelIds = [],
  conversationChannelIds = [],
}: RunGroupingPipelineOptions<E, R>) {
  const startedAt = yield* Clock.currentTimeMillis;

  const reusable = reusableStages({ input, request, draft });
  const staged = (stages: DraftStages) => ({ version: 1 as const, request, ...stages });
  const mapped = yield* Option.match(reusable.map, {
    onSome: (restored) => Effect.succeed(restored),
    onNone: () =>
      runMapStage({
        importId,
        input,
        embeddingModel: embeddings ? Option.some(config.embeddingModel) : Option.none(),
        dimensions: CHAT_IMPORT_GROUPING_EMBEDDING_DIMENSIONS,
      }).pipe(
        Effect.map((fresh) => ({ ...fresh, draftMap: encodeDraftMap(fresh) })),
        Effect.tap((fresh) => saveDraft(staged({ map: fresh.draftMap }))),
      ),
  });
  const mappedAt = yield* Clock.currentTimeMillis;
  const { featureSet, graph, partition, draftMap } = mapped;
  const minSize = coreCommunityMinSize(graph);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": request,
    "slack_import.grouping.map_reused": Option.isSome(reusable.map),
    "slack_import.grouping.map_ms": mappedAt - startedAt,
    "slack_import.grouping.graph_nodes": graph.nodes.length,
    "slack_import.grouping.min_community_size": minSize,
  });

  const naming = yield* Option.match(reusable.naming, {
    onSome: (saved) => Effect.succeed(saved),
    onNone: () =>
      runNamingStage({
        importId,
        model: config.namingModel,
        providerOrder: Option.getOrUndefined(config.namingProviderOrder),
        allowFallbacks: config.allowProviderFallbacks,
        reasoningEffort: Option.getOrUndefined(config.namingReasoningEffort),
        workspaceName,
        featureSet,
        graph,
        partition,
        minSize,
      }).pipe(Effect.tap((fresh) => saveDraft(staged({ map: draftMap, naming: fresh })))),
  });
  const namedAt = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({
    "slack_import.grouping.naming_reused": Option.isSome(reusable.naming),
    "slack_import.grouping.naming_ms": namedAt - mappedAt,
    "slack_import.grouping.named": naming.circles.length,
  });

  const circles = applyReview({ named: naming.circles, review: naming.review, partition });
  const seeds = selectCoreSeeds({ partition, circles, minSize });
  const placements = propagateLabels({ graph, seeds, thresholds });
  const escalation = yield* Option.match(reusable.escalation, {
    onSome: (saved) => Effect.succeed(saved),
    onNone: () =>
      runEscalation({
        workspaceName,
        featureSet,
        graph,
        circles,
        seeds,
        placements,
        classifier: config.classifier,
        jevModel: config.jevModel,
        llmModel: config.escalationModel,
        llmProviderOrder: Option.getOrUndefined(config.escalationProviderOrder),
        llmAllowFallbacks: config.allowProviderFallbacks,
        llmReasoningEffort: config.escalationReasoningEffort,
      }).pipe(
        Effect.tap((fresh) => saveDraft(staged({ map: draftMap, naming, escalation: fresh }))),
      ),
  });
  const escalatedAt = yield* Clock.currentTimeMillis;
  const escalated = Array.filter(placements, (placement) => placement.outcome === "escalate");

  yield* Effect.annotateCurrentSpan({
    "slack_import.grouping.escalation_reused": Option.isSome(reusable.escalation),
    "slack_import.grouping.escalation_ms": escalatedAt - namedAt,
    "slack_import.grouping.escalation_answers": escalation.answers.length,
    "slack_import.grouping.escalation_unanswered": escalated.length - escalation.answers.length,
  });

  const shared = sharedCandidates({ features: featureSet.features, sharedChannelIds });
  const conversation = sharedCandidates({
    features: featureSet.features,
    sharedChannelIds: conversationChannelIds,
  });
  const sharedResult = isolateSharedChannels({
    result: assembleProposal({
      featureSet,
      graph,
      circles,
      seeds,
      placements,
      escalations: new Map(
        Array.map(escalation.answers, (answer) => [answer.sourceChannelId, answer] as const),
      ),
      caps: {
        ...caps,
        maxGroups: Math.max(caps.maxGroups - shared.length - conversation.length, 1),
      },
      thresholds,
    }),
    features: featureSet.features,
    shared,
  });
  const grouped = HashSet.fromIterable(
    Array.flatMap(sharedResult.groups, ({ channelIds }) => channelIds),
  );
  const result = isolateSharedChannels({
    result: sharedResult,
    features: featureSet.features,
    shared: Array.filter(conversation, ({ channel }) =>
      HashSet.has(grouped, channel.sourceChannelId),
    ),
  });
  const assembledAt = yield* Clock.currentTimeMillis;
  const costUsd = pipe(
    Option.all([Option.fromNullable(naming.costUsd), Option.fromNullable(escalation.costUsd)]),
    Option.map(Number.sumAll),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.grouping.assemble_ms": assembledAt - escalatedAt,
    "slack_import.grouping.circles": result.stats.circles,
    "slack_import.grouping.escalated": result.stats.escalated,
    "slack_import.grouping.inactive": result.stats.inactive,
    "slack_import.grouping.bot_feeds": result.stats.botFeeds,
    "slack_import.grouping.flagged": result.stats.flagged,
    "slack_import.grouping.merged_for_cap": result.stats.mergedForCap,
    "slack_import.grouping.folded": result.stats.folded,
    "slack_import.grouping.skipped": result.stats.skipped,
    "slack_import.grouping.probe_queued": result.stats.probeQueued,
    "slack_import.grouping.shared": shared.length,
    "chat_import.grouping.conversation_channels": conversation.length,
    ...Option.match(costUsd, {
      onNone: () => ({}),
      onSome: (cost) => ({ "slack_import.grouping.cost_usd": cost }),
    }),
  });

  return {
    result,
    draft: staged({ map: draftMap, naming, escalation }),
    costUsd: Option.getOrNull(costUsd),
    timingsMs: {
      map: mappedAt - startedAt,
      naming: namedAt - mappedAt,
      escalation: escalatedAt - namedAt,
      assemble: assembledAt - escalatedAt,
    },
    models: {
      naming: naming.model,
      escalation: pipe(
        Option.liftPredicate(escalation, ({ answers }) => answers.length > 0),
        Option.map(({ classifier }) =>
          classifier === "jev" ? config.jevModel : config.escalationModel,
        ),
        Option.getOrNull,
      ),
      embedding: draftMap.embeddingModel,
    },
  };
});
