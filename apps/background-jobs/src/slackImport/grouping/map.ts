import type {
  ChannelFeatures,
  DraftMapSchema,
  FeatureSet,
  GroupingInput,
  Partition,
  SimilarityGraph,
} from "@reintersect/slack-export/grouping";
import {
  blendedTextNeighbors,
  buildFeatures,
  detectCommunities,
  embeddingText,
  fuseGraph,
  GROUPING_NEIGHBORS,
  LEIDEN_SEED,
  socialNeighbors,
  tfidfNeighbors,
} from "@reintersect/slack-export/grouping";
import { Array, Effect, Equivalence, Option, Order, pipe } from "effect";
import { embedTexts } from "#ai/embeddings";

interface GroupingMap {
  readonly featureSet: FeatureSet;
  readonly graph: SimilarityGraph;
  readonly partition: Partition;
}

interface MappedGrouping extends GroupingMap {
  readonly embeddingModel: string | null;
}

const graphIndexes = (features: ReadonlyArray<ChannelFeatures>) =>
  pipe(
    features,
    Array.filter((feature) => feature.role === "graph"),
    Array.map((feature) => feature.index),
  );

interface TextViewOptions {
  readonly importId: string;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly indexes: ReadonlyArray<number>;
  readonly embeddingModel: Option.Option<string>;
  readonly dimensions: number;
}

const textView = Effect.fn("slackImport.grouping.textView")(function* ({
  importId,
  features,
  indexes,
  embeddingModel,
  dimensions,
}: TextViewOptions) {
  const size = features.length;
  const tfidf = () => ({
    neighbors: tfidfNeighbors({ size, indexes, features, k: GROUPING_NEIGHBORS }),
    embeddingModel: Option.none<string>(),
  });

  return yield* Option.match(embeddingModel, {
    onNone: () => Effect.sync(tfidf),
    onSome: (model) =>
      embedTexts({
        model,
        texts: Array.map(indexes, (index) => embeddingText(features[index])),
        dimensions,
        observability: {
          spanName: "slack_grouping_embeddings",
          properties: { import_id: importId },
        },
      }).pipe(
        Effect.map(({ vectors }) => ({
          neighbors: blendedTextNeighbors({
            size,
            indexes,
            features,
            vectors,
            k: GROUPING_NEIGHBORS,
          }),
          embeddingModel: Option.some(model),
        })),
        Effect.catchTag("EmbeddingError", (error) =>
          Effect.logWarning("Slack grouping embeddings failed, using TF-IDF text similarity", {
            importId,
            model,
            message: error.message,
          }).pipe(Effect.zipRight(Effect.sync(tfidf))),
        ),
      ),
  });
});

interface RunMapStageOptions {
  readonly importId: string;
  readonly input: GroupingInput;
  readonly embeddingModel: Option.Option<string>;
  readonly dimensions: number;
}

export const runMapStage = Effect.fn("slackImport.grouping.map")(function* ({
  importId,
  input,
  embeddingModel,
  dimensions,
}: RunMapStageOptions) {
  const featureSet = buildFeatures(input);
  const { features } = featureSet;
  const indexes = graphIndexes(features);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.grouping.channels": features.length,
  });

  const text = yield* textView({ importId, features, indexes, embeddingModel, dimensions });
  const social = socialNeighbors({
    size: features.length,
    indexes,
    features,
    k: GROUPING_NEIGHBORS,
  });
  const graph = fuseGraph({ features, text: text.neighbors, social, k: GROUPING_NEIGHBORS });
  const partition = detectCommunities({ graph, features, seed: LEIDEN_SEED });

  yield* Effect.annotateCurrentSpan({
    "slack_import.grouping.graph_nodes": graph.nodes.length,
    "slack_import.grouping.graph_edges": graph.edges.length,
    "slack_import.grouping.communities": partition.communities.length,
    "slack_import.grouping.resolution": partition.resolution,
    "slack_import.grouping.stability": partition.stability,
    "slack_import.grouping.embedding_model": Option.getOrElse(text.embeddingModel, () => "tfidf"),
    "slack_import.grouping.embedding_fallback":
      Option.isSome(embeddingModel) && Option.isNone(text.embeddingModel),
  });

  return { featureSet, graph, partition, embeddingModel: Option.getOrNull(text.embeddingModel) };
});

export const encodeDraftMap = ({
  featureSet,
  graph,
  partition,
  embeddingModel,
}: MappedGrouping): typeof DraftMapSchema.Type => ({
  channelIds: Array.map(featureSet.features, (feature) => feature.channel.slackChannelId),
  communities: Array.map(partition.communities, (community) => community.members),
  edges: Array.map(graph.edges, (edge) => [edge.source, edge.target, edge.weight] as const),
  embeddingModel,
  resolution: partition.resolution,
});

const sameNumbers = Array.getEquivalence(Equivalence.number);

const sameStrings = Array.getEquivalence(Equivalence.string);

interface RestoreMapOptions {
  readonly input: GroupingInput;
  readonly draftMap: typeof DraftMapSchema.Type;
}

export const restoreMap = ({ input, draftMap }: RestoreMapOptions) => {
  const featureSet = buildFeatures(input);
  const nodes = graphIndexes(featureSet.features);
  const channelIds = Array.map(featureSet.features, (feature) => feature.channel.slackChannelId);
  const members = Array.sort(Array.flatten(draftMap.communities), Order.number);

  if (!sameStrings(channelIds, draftMap.channelIds)) return Option.none<GroupingMap>();
  if (!sameNumbers(members, nodes)) return Option.none<GroupingMap>();

  return Option.some<GroupingMap>({
    featureSet,
    graph: {
      nodes,
      edges: Array.map(draftMap.edges, ([source, target, weight]) => ({ source, target, weight })),
    },
    partition: {
      communities: Array.map(draftMap.communities, (communityMembers, id) => ({
        id,
        members: communityMembers,
      })),
      resolution: draftMap.resolution,
      stability: 1,
    },
  });
};
