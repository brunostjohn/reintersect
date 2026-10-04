import type {
  DraftCircle,
  DraftEscalationSchema,
  FeatureSet,
  Placement,
  SimilarityGraph,
} from "@reintersect/chat-import/grouping";
import type { ReasoningEffort } from "#ai";
import {
  channelsMovedToGeneral,
  ESCALATION_CANDIDATE_CIRCLES,
} from "@reintersect/chat-import/grouping";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Number, Option, Order, pipe, Record } from "effect";
import { classifyWithJev } from "#chatImport/grouping/escalationJev";
import { classifyWithLlm } from "#chatImport/grouping/escalationLlm";

interface SeededLink {
  readonly index: number;
  readonly key: string;
  readonly weight: number;
}

interface CircleWeight {
  readonly key: string;
  readonly weight: number;
}

const BY_WEIGHT_THEN_KEY = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (circle: CircleWeight) => circle.weight),
  Order.mapInput(Order.string, (circle: CircleWeight) => circle.key),
);

export interface RunEscalationOptions {
  readonly workspaceName: string;
  readonly featureSet: FeatureSet;
  readonly graph: SimilarityGraph;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly seeds: ReadonlyMap<number, string>;
  readonly placements: ReadonlyArray<Placement>;
  readonly classifier: "jev" | "llm";
  readonly jevModel: string;
  readonly llmModel: string;
  readonly llmProviderOrder?: ReadonlyArray<string>;
  readonly llmAllowFallbacks?: boolean;
  readonly llmReasoningEffort?: ReasoningEffort;
}

const seededLinks = ({ graph, seeds }: RunEscalationOptions, escalated: HashSet.HashSet<number>) =>
  pipe(
    graph.edges,
    Array.flatMap(({ source, target, weight }) => [
      { index: source, neighbor: target, weight },
      { index: target, neighbor: source, weight },
    ]),
    Array.filterMap(({ index, neighbor, weight }) =>
      pipe(
        Option.fromNullable(seeds.get(neighbor)),
        Option.filter(() => HashSet.has(escalated, index)),
        Option.map((key): SeededLink => ({ index, key, weight })),
      ),
    ),
    Array.groupBy((link) => String(link.index)),
  );

const likelyCircleKeys = (links: ReadonlyArray<SeededLink>) =>
  pipe(
    Array.groupBy(links, (link) => link.key),
    Record.toEntries,
    Array.map(([key, group]) => ({
      key,
      weight: Number.sumAll(Array.map(group, (link) => link.weight)),
    })),
    Array.sort(BY_WEIGHT_THEN_KEY),
    Array.take(ESCALATION_CANDIDATE_CIRCLES),
    Array.map((circle) => circle.key),
  );

const escalationCandidates = (options: RunEscalationOptions) => {
  const movedToGeneral = channelsMovedToGeneral(options.featureSet);
  const escalated = Array.filter(
    options.placements,
    (placement) =>
      placement.outcome === "escalate" && !HashSet.has(movedToGeneral, placement.index),
  );
  const channels = HashMap.fromIterable(
    Array.map(options.featureSet.features, (feature) => [feature.index, feature.channel] as const),
  );
  const links = seededLinks(
    options,
    HashSet.fromIterable(Array.map(escalated, (placement) => placement.index)),
  );

  return Array.filterMap(escalated, (placement) =>
    Option.map(HashMap.get(channels, placement.index), (channel) => ({
      index: placement.index,
      sourceChannelId: channel.sourceChannelId,
      name: channel.name,
      topic: channel.topic,
      purpose: channel.purpose,
      memberCount: channel.memberCount,
      candidateCircleKeys: Option.match(Record.get(links, String(placement.index)), {
        onNone: () => Option.toArray(placement.circleKey),
        onSome: likelyCircleKeys,
      }),
    })),
  );
};

export const runEscalation = Effect.fn("chatImport.grouping.escalation")(function* (
  options: RunEscalationOptions,
) {
  const typeSafe = yield* TypeSafe;

  const {
    workspaceName,
    featureSet,
    circles,
    classifier,
    jevModel,
    llmModel,
    llmProviderOrder,
    llmAllowFallbacks,
    llmReasoningEffort,
  } = options;
  const candidates = escalationCandidates(options);

  yield* Effect.annotateCurrentSpan({
    "slack_grouping.escalation.candidates": candidates.length,
    "slack_grouping.escalation.classifier": classifier,
    "slack_grouping.escalation.jev_configured": typeSafe.isConfigured,
  });

  if (!(Array.isNonEmptyReadonlyArray(candidates) && Array.isNonEmptyReadonlyArray(circles))) {
    yield* Effect.annotateCurrentSpan({
      "slack_grouping.escalation.unanswered": candidates.length,
    });

    return { classifier, answers: [], costUsd: 0 } satisfies typeof DraftEscalationSchema.Type;
  }

  const jev = yield* Effect.if(classifier === "jev" && typeSafe.isConfigured, {
    onTrue: () =>
      classifyWithJev({
        providerLabel: featureSet.providerLabel,
        workspaceName,
        circles,
        candidates,
        model: jevModel,
      }),
    onFalse: () => Effect.succeed({ answers: [], fallbacks: candidates }),
  });
  const llm = yield* Effect.if(Array.isNonEmptyReadonlyArray(jev.fallbacks), {
    onTrue: () =>
      classifyWithLlm({
        providerLabel: featureSet.providerLabel,
        workspaceName,
        circles,
        candidates: jev.fallbacks,
        model: llmModel,
        providerOrder: llmProviderOrder,
        allowFallbacks: llmAllowFallbacks,
        reasoningEffort: llmReasoningEffort,
      }),
    onFalse: () => Effect.succeed({ answers: [], costUsd: 0 }),
  });
  const unanswered = candidates.length - jev.answers.length - llm.answers.length;

  yield* Effect.annotateCurrentSpan({
    "slack_grouping.escalation.jev_answered": jev.answers.length,
    "slack_grouping.escalation.llm_answered": llm.answers.length,
    "slack_grouping.escalation.unanswered": unanswered,
  });
  yield* Effect.when(
    Effect.logWarning(
      "Slack grouping escalation left channels unanswered, placing them by best fit",
      {
        channels: unanswered,
        candidates: candidates.length,
      },
    ),
    () => unanswered > 0,
  );

  return {
    classifier: Array.isNonEmptyReadonlyArray(jev.answers) ? "jev" : "llm",
    answers: [...jev.answers, ...llm.answers],
    costUsd: llm.costUsd,
  } satisfies typeof DraftEscalationSchema.Type;
});
