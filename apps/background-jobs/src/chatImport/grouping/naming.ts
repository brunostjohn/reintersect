import type { ChatImportProviderLabel } from "@reintersect/chat-import";
import type {
  CircleReview,
  DraftNamingSchema,
  FeatureSet,
  NamedCircle,
  NamingCommunity,
  Partition,
  SimilarityGraph,
} from "@reintersect/chat-import/grouping";
import type { ReasoningEffort } from "#ai";
import {
  CircleNamingSchema,
  CircleReviewSchema,
  channelsMovedToGeneral,
  GROUPING_PROMPT_VERSION,
  NAMING_BATCH_SIZE,
  namingCommunities,
  namingPrompt,
  reviewPrompt,
} from "@reintersect/chat-import/grouping";
import { Array, Effect, Either, HashMap, HashSet, Number, Option, pipe, Schedule } from "effect";
import { countGenerationAttempts } from "#ai/generationObservability";
import { StreamObjectError, streamObject } from "#ai/streamObject";
import { CHAT_IMPORT_GROUPING_NAMING_CONCURRENCY } from "#chatImport/grouping/config";

const MALFORMED_OUTPUT_RETRIES = 2;

const MISSING_COMMUNITY_RETRIES = 0;

const REVIEW_SAMPLE_CHANNELS = 5;

const MIN_REVIEWED_CIRCLES = 2;

const EMPTY_REVIEW: CircleReview = { merges: [], renames: [] };

const isTransportFailure = (error: StreamObjectError) => error.reason === "transport";

const isOutputFailure = (error: StreamObjectError) =>
  error.reason === "malformed" || error.reason === "truncated";

const TRANSPORT_RETRY = Schedule.exponential("1 second").pipe(
  Schedule.union(Schedule.spaced("15 seconds")),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
  Schedule.upTo("2 minutes"),
  Schedule.whileInput(isTransportFailure),
);

const withNamingRetry =
  (outputRetries: number) =>
  <A, R>(call: Effect.Effect<A, StreamObjectError, R>) =>
    call.pipe(
      Effect.retry(TRANSPORT_RETRY),
      Effect.retry({ times: outputRetries, while: isOutputFailure }),
      countGenerationAttempts,
    );

interface ModelCallOptions {
  readonly importId: string;
  readonly model: string;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
  readonly reasoningEffort?: ReasoningEffort;
}

interface NameBatchOptions extends ModelCallOptions {
  readonly providerLabel: ChatImportProviderLabel;
  readonly workspaceName: string;
  readonly batch: ReadonlyArray<NamingCommunity>;
}

const requestNames = ({
  importId,
  model,
  providerOrder,
  allowFallbacks,
  reasoningEffort,
  providerLabel,
  workspaceName,
  batch,
}: NameBatchOptions) => {
  const communityIds = HashSet.fromIterable(Array.map(batch, (community) => community.communityId));

  return streamObject({
    model,
    prompt: namingPrompt({ providerLabel, workspaceName, communities: batch }),
    schema: CircleNamingSchema,
    schemaName: "circle_naming",
    providerOrder,
    allowFallbacks,
    reasoningEffort,
    sessionId: `slack-grouping-${importId}`,
    observability: {
      spanName: "slack_grouping_naming",
      prompt: { name: "slack_grouping_naming", version: GROUPING_PROMPT_VERSION },
      properties: { import_id: importId },
    },
  }).pipe(
    Effect.map(({ value, costUsd }) => ({
      circles: pipe(
        value.circles,
        Array.filter(
          (circle) =>
            HashSet.has(communityIds, circle.communityId) && circle.name.trim().length > 0,
        ),
        Array.dedupeWith((left, right) => left.communityId === right.communityId),
      ),
      costUsd: Option.fromNullable(costUsd),
    })),
    Effect.filterOrFail(
      ({ circles }) => Array.isNonEmptyReadonlyArray(circles),
      () =>
        new StreamObjectError({
          reason: "malformed",
          message: "Model output named none of the batch's communities",
        }),
    ),
  );
};

const nameBatch = Effect.fn("chatImport.grouping.nameBatch")(function* (options: NameBatchOptions) {
  const named = yield* withNamingRetry(MALFORMED_OUTPUT_RETRIES)(requestNames(options));
  const namedIds = HashSet.fromIterable(Array.map(named.circles, (circle) => circle.communityId));
  const missing = Array.filter(
    options.batch,
    (community) => !HashSet.has(namedIds, community.communityId),
  );

  yield* Effect.annotateCurrentSpan({ "slack_import.grouping.batch_missing": missing.length });

  const followUp = yield* Effect.if(Array.isNonEmptyReadonlyArray(missing), {
    onTrue: () =>
      withNamingRetry(MISSING_COMMUNITY_RETRIES)(requestNames({ ...options, batch: missing })).pipe(
        Effect.catchTag("StreamObjectError", (error) =>
          Effect.logWarning("Slack grouping naming follow-up failed, using fallback names", {
            importId: options.importId,
            communities: missing.length,
            reason: error.reason,
          }).pipe(
            Effect.as({ circles: Array.empty<NamedCircle>(), costUsd: Option.none<number>() }),
          ),
        ),
      ),
    onFalse: () => Effect.succeed({ circles: Array.empty<NamedCircle>(), costUsd: Option.some(0) }),
  });

  return {
    circles: Array.appendAll(named.circles, followUp.circles),
    costUsd: Option.map(Option.all([named.costUsd, followUp.costUsd]), Number.sumAll),
  };
});

interface ReviewCirclesOptions extends ModelCallOptions {
  readonly providerLabel: ChatImportProviderLabel;
  readonly workspaceName: string;
  readonly circles: ReadonlyArray<NamedCircle>;
  readonly communities: ReadonlyArray<NamingCommunity>;
}

const reviewCircles = Effect.fn("chatImport.grouping.reviewCircles")(function* ({
  importId,
  model,
  providerOrder,
  allowFallbacks,
  reasoningEffort,
  providerLabel,
  workspaceName,
  circles,
  communities,
}: ReviewCirclesOptions) {
  const channelsOf = HashMap.fromIterable(
    Array.map(communities, ({ communityId, channels }) => [communityId, channels] as const),
  );

  return yield* withNamingRetry(MALFORMED_OUTPUT_RETRIES)(
    streamObject({
      model,
      prompt: reviewPrompt({
        providerLabel,
        workspaceName,
        circles: Array.map(circles, ({ communityId, name, description }) => ({
          communityId,
          name,
          description,
          sampleChannelNames: pipe(
            HashMap.get(channelsOf, communityId),
            Option.getOrElse(Array.empty),
            Array.take(REVIEW_SAMPLE_CHANNELS),
            Array.map((channel) => channel.name),
          ),
        })),
      }),
      schema: CircleReviewSchema,
      schemaName: "circle_review",
      providerOrder,
      allowFallbacks,
      reasoningEffort,
      sessionId: `slack-grouping-${importId}`,
      observability: {
        spanName: "slack_grouping_review",
        prompt: { name: "slack_grouping_review", version: GROUPING_PROMPT_VERSION },
        properties: { import_id: importId },
      },
    }),
  ).pipe(
    Effect.map(({ value, costUsd }) => ({ review: value, costUsd: Option.fromNullable(costUsd) })),
    Effect.catchTag("StreamObjectError", (error) =>
      Effect.logWarning("Slack grouping review failed, keeping the named circles", {
        importId,
        reason: error.reason,
      }).pipe(Effect.as({ review: EMPTY_REVIEW, costUsd: Option.none<number>() })),
    ),
  );
});

interface RunNamingStageOptions extends ModelCallOptions {
  readonly workspaceName: string;
  readonly featureSet: FeatureSet;
  readonly graph: SimilarityGraph;
  readonly partition: Partition;
  readonly minSize?: number;
}

export const runNamingStage = Effect.fn("chatImport.grouping.naming")(function* ({
  importId,
  model,
  providerOrder,
  allowFallbacks,
  reasoningEffort,
  workspaceName,
  featureSet,
  graph,
  partition,
  minSize,
}: RunNamingStageOptions) {
  const companyWide = channelsMovedToGeneral(featureSet);
  const communities = namingCommunities({
    partition,
    features: featureSet.features,
    graph,
    companyWide,
    minSize,
  });
  const batches = Array.chunksOf(communities, NAMING_BATCH_SIZE);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.grouping.company_wide": HashSet.size(companyWide),
    "slack_import.grouping.communities": communities.length,
    "slack_import.grouping.naming_batches": batches.length,
  });

  if (!Array.isNonEmptyReadonlyArray(batches)) {
    return {
      circles: [],
      review: EMPTY_REVIEW,
      model,
      costUsd: 0,
    } satisfies typeof DraftNamingSchema.Type;
  }

  const named = yield* Effect.forEach(
    batches,
    (batch) =>
      Effect.either(
        nameBatch({
          importId,
          model,
          providerOrder,
          allowFallbacks,
          reasoningEffort,
          providerLabel: featureSet.providerLabel,
          workspaceName,
          batch,
        }),
      ),
    { concurrency: CHAT_IMPORT_GROUPING_NAMING_CONCURRENCY },
  );
  const [failures, answered] = Array.separate(named);
  const modelCircles = Array.flatMap(answered, (batch) => batch.circles);
  const namedIds = HashSet.fromIterable(Array.map(modelCircles, (circle) => circle.communityId));
  const fallbacks = pipe(
    communities,
    Array.filter((community) => !HashSet.has(namedIds, community.communityId)),
    Array.map((community) => community.fallback),
  );
  const circles = Array.appendAll(modelCircles, fallbacks);

  yield* Effect.when(
    Effect.logWarning("Slack grouping naming fell back to names built from the channels", {
      importId,
      failedBatches: failures.length,
      fallbackNamed: fallbacks.length,
      reasons: Array.join(Array.dedupe(Array.map(failures, (failure) => failure.reason)), ","),
    }),
    () => Array.isNonEmptyReadonlyArray(fallbacks),
  );

  const reviewed = yield* Effect.if(circles.length >= MIN_REVIEWED_CIRCLES, {
    onTrue: () =>
      reviewCircles({
        importId,
        model,
        providerOrder,
        allowFallbacks,
        reasoningEffort,
        providerLabel: featureSet.providerLabel,
        workspaceName,
        circles,
        communities,
      }),
    onFalse: () => Effect.succeed({ review: EMPTY_REVIEW, costUsd: Option.some(0) }),
  });
  const { review } = reviewed;
  const callCosts = Array.append(
    Array.map(named, (batch) => Option.flatMap(Either.getRight(batch), (answer) => answer.costUsd)),
    reviewed.costUsd,
  );
  const cost = Option.map(Option.all(callCosts), Number.sumAll);

  yield* Effect.annotateCurrentSpan({
    "slack_import.grouping.named": modelCircles.length,
    "slack_import.grouping.fallback_named": fallbacks.length,
    "slack_import.grouping.coherent": Array.filter(circles, (circle) => circle.coherent).length,
    "slack_import.grouping.naming_failed_batches": failures.length,
    "slack_import.grouping.review_merges": review.merges.length,
    "slack_import.grouping.review_renames": review.renames.length,
    ...Option.match(cost, {
      onNone: () => ({}),
      onSome: (costUsd) => ({ "slack_import.grouping.naming_cost_usd": costUsd }),
    }),
  });

  return {
    circles,
    review,
    model,
    costUsd: Option.getOrNull(cost),
  } satisfies typeof DraftNamingSchema.Type;
});
