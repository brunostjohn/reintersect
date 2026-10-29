import type { CorpusRoomOptions, StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { CascadeUnit } from "#stories/assign/types";
import type {
  DetectionRoom,
  EdgeSignals,
  StoryExplicitLink,
  StoryUnitMeta,
} from "#stories/themes/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option, Schema } from "effect";
import { STORY_DETECTION_SEMANTIC, storyRoomGraph } from "#stories/themes/edges";
import {
  agentChatUnitKey,
  callUnitKey,
  conversationUnitKey,
  StoryUnitEligibility,
} from "#stories/units/types";

const NO_EMBEDDINGS: UnitEmbeddings = HashMap.empty();

const isEligible = ({ draft }: LoadedStoryUnit) =>
  StoryUnitEligibility.$is("Eligible")(draft.eligibility);

export const corpusRoomKeys = (units: ReadonlyArray<LoadedStoryUnit>) =>
  Array.dedupe(Array.map(Array.filter(units, isEligible), ({ draft }) => draft.roomKey));

export const roomUnits = ({ units, roomKey }: CorpusRoomOptions) =>
  Array.filter(units, (unit) => isEligible(unit) && unit.draft.roomKey === roomKey);

const embeddingOf = (options: CorpusRoomOptions, unitKey: string) =>
  HashMap.get(options.embeddings ?? NO_EMBEDDINGS, unitKey);

export const corpusExplicitLinks = (corpus: StoriesCorpus) => [
  ...Array.flatMap(corpus.conversations, ({ id, mentionIds }) =>
    Array.map(
      mentionIds,
      (target): StoryExplicitLink => ({
        kind: "mention",
        source: conversationUnitKey(id),
        target: conversationUnitKey(target),
      }),
    ),
  ),
  ...Array.flatMap(corpus.calls, ({ id, topicPostIds }) =>
    Array.map(
      topicPostIds,
      (target): StoryExplicitLink => ({
        kind: "callTopic",
        source: callUnitKey(id),
        target: conversationUnitKey(target),
      }),
    ),
  ),
  ...Array.filterMap(corpus.agentChats, ({ id, initiatedFromPostId }) =>
    Option.map(
      initiatedFromPostId,
      (target): StoryExplicitLink => ({
        kind: "initiatedFrom",
        source: agentChatUnitKey(id),
        target: conversationUnitKey(target),
      }),
    ),
  ),
];

export const corpusEdgeSignals = (options: CorpusRoomOptions) => {
  const units = roomUnits(options);
  const keys = HashSet.fromIterable(Array.map(units, ({ draft }) => draft.sourceKey));

  return {
    units: Array.map(units, ({ draft }) => ({
      unitKey: draft.sourceKey,
      embedding: embeddingOf(options, draft.sourceKey),
      participantIds: draft.participantIds,
      entityKeys: draft.entityKeys,
      resourceKeys: draft.resourceKeys,
      startedAt: draft.startedAt,
      lastActivityAt: draft.lastActivityAt,
    })),
    explicit: Array.filter(
      corpusExplicitLinks(options.corpus),
      ({ source, target }) => HashSet.has(keys, source) && HashSet.has(keys, target),
    ),
    similar: [],
  } satisfies EdgeSignals;
};

export const corpusCascadeUnits = (options: CorpusRoomOptions) =>
  Array.map(
    roomUnits(options),
    ({ draft }): CascadeUnit => ({
      unitKey: draft.sourceKey,
      kind: draft.kind,
      sourceId: draft.sourceId,
      gate: Schema.decodeUnknownOption(StoryGateSchema)(draft.gateKey),
      eligible: true,
      embedding: embeddingOf(options, draft.sourceKey),
      startedAt: draft.startedAt,
      lastActivityAt: draft.lastActivityAt,
      memberships: [],
      triggers: [],
    }),
  );

export const corpusUnitMeta = (corpus: StoriesCorpus, units: ReadonlyArray<LoadedStoryUnit>) => {
  const decided = HashSet.fromIterable(
    Array.filterMap(corpus.conversations, ({ id, decision }) =>
      Option.as(decision, conversationUnitKey(id)),
    ),
  );
  const replies = HashMap.fromIterable(
    Array.map(
      corpus.conversations,
      ({ id, messages }) => [conversationUnitKey(id), messages.length - 1] as const,
    ),
  );

  return HashMap.fromIterable(
    Array.map(units, ({ draft }) => [
      draft.sourceKey,
      {
        kind: draft.kind,
        hasDecision: HashSet.has(decided, draft.sourceKey),
        replyCount: Option.getOrElse(HashMap.get(replies, draft.sourceKey), () => 0),
        assigned: false,
        startedAt: draft.startedAt,
        lastActivityAt: draft.lastActivityAt,
      } satisfies StoryUnitMeta,
    ]),
  );
};

export const corpusDetectionRoom = (options: CorpusRoomOptions) => {
  const signals = corpusEdgeSignals(options);
  const features = HashMap.fromIterable(
    Array.map(signals.units, (unit) => [unit.unitKey, unit] as const),
  );
  const units = Array.filterMap(corpusCascadeUnits(options), (unit) =>
    Option.map(HashMap.get(features, unit.unitKey), (unitFeatures) => ({
      unit,
      features: unitFeatures,
      judgement: Option.none(),
    })),
  );

  return {
    roomKey: options.roomKey,
    gate: Schema.decodeUnknownOption(StoryGateSchema)(options.roomKey),
    candidates: options.candidates ?? [],
    units: HashMap.fromIterable(Array.map(units, (entry) => [entry.unit.unitKey, entry] as const)),
    meta: corpusUnitMeta(options.corpus, roomUnits(options)),
    graph: storyRoomGraph(signals, STORY_DETECTION_SEMANTIC),
  } satisfies DetectionRoom;
};
