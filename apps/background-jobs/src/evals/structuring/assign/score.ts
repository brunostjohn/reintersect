import type { ChatScript } from "@reintersect/chat-structuring/script";
import type {
  BatchLog,
  CandidateLog,
  SimulationResult,
} from "@reintersect/chat-structuring/simulate";
import { SMALLTALK } from "@reintersect/chat-structuring/contract";
import {
  exactMatchScore,
  oneToOneScore,
  precisionRecall,
  ratio,
  shenFScore,
  smalltalkAsSingletons,
  variationOfInformationScore,
} from "@reintersect/chat-structuring/metrics";
import { scriptMessages } from "@reintersect/chat-structuring/script";
import { CASCADE_SIMULATION } from "@reintersect/chat-structuring/simulate";
import { Array, Duration, Equivalence, HashSet, Option, pipe, Record } from "effect";
import {
  correctUnder,
  deletedIds,
  finalLabel,
  goldAt,
  greedyMapping,
  labelAt,
  snapshotsOf,
} from "#evals/structuring/assign/labels";

export interface MessageOutcome {
  readonly scriptId: string;
  readonly circleId: string;
  readonly messageId: string;
  readonly gold: string;
  readonly label: Option.Option<string>;
  readonly arrival: boolean;
  readonly batch: boolean;
  readonly recheck: boolean;
  readonly final: boolean;
  readonly explicit: boolean;
  readonly escalated: boolean;
  readonly resumption: boolean;
  readonly newTopic: Option.Option<{ readonly gold: boolean; readonly predicted: boolean }>;
}

export interface RetrievalCount {
  readonly eligible: number;
  readonly hits: number;
}

const resumptions = (script: ChatScript) => {
  const liveMs = Duration.toMillis(CASCADE_SIMULATION.liveWindow);
  const all = scriptMessages(script);

  return HashSet.fromIterable(
    Array.filterMap(all, (message, index) =>
      pipe(
        Array.findLast(Array.take(all, index), (earlier) => earlier.gold === message.gold),
        Option.filter(
          (earlier) => message.gold !== SMALLTALK && message.atMs - earlier.atMs >= liveMs,
        ),
        Option.map(() => message.id),
      ),
    ),
  );
};

const sameLabel = Option.getEquivalence(Equivalence.string);

const inCircle = (circleId: string) => (label: Option.Option<string>) =>
  Option.map(label, (value) => (value === SMALLTALK ? value : `${circleId}/${value}`));

export const messageOutcomes = (script: ChatScript, result: SimulationResult) => {
  const deleted = deletedIds(script);
  const gold = goldAt(script);
  const timelines = Array.filter(
    result.timelines,
    ({ messageId }) => !HashSet.has(deleted, messageId),
  );
  const finals = new Map(
    Array.map(timelines, (timeline) => [timeline.messageId, finalLabel(timeline)] as const),
  );
  const mapped = correctUnder(
    greedyMapping(
      Array.filterMap(timelines, (timeline) =>
        Option.map(
          Option.filter(
            inCircle(timeline.circleId)(finals.get(timeline.messageId) ?? Option.none()),
            (label) => label !== SMALLTALK,
          ),
          (label) => [label, gold(timeline.messageId, Number.POSITIVE_INFINITY)] as const,
        ),
      ),
    ),
  );
  const messages = new Map(
    Array.map(scriptMessages(script), (message) => [message.id, message] as const),
  );
  const escalated = HashSet.fromIterable(result.escalated);
  const resumed = resumptions(script);

  return Array.map(timelines, (timeline): MessageOutcome => {
    const snapshots = snapshotsOf(timeline);
    const message = messages.get(timeline.messageId);
    const label = finals.get(timeline.messageId) ?? Option.none();
    const correct = (candidate: Option.Option<string>, goldKey: string) =>
      mapped(inCircle(timeline.circleId)(candidate), goldKey);
    const at = (atMs: number) => correct(labelAt(timeline, atMs), gold(timeline.messageId, atMs));
    const parentLabel = Option.flatMap(Option.fromNullable(message?.replyToId), (parent) =>
      Option.fromNullable(finals.get(parent)),
    );

    return {
      scriptId: script.id,
      circleId: timeline.circleId,
      messageId: timeline.messageId,
      gold: gold(timeline.messageId, Number.POSITIVE_INFINITY),
      label,
      arrival: at(snapshots.arrival),
      batch: at(snapshots.batch),
      recheck: at(snapshots.recheck),
      final: correct(label, gold(timeline.messageId, Number.POSITIVE_INFINITY)),
      explicit: message?.pane === true || message?.threadRootId !== undefined,
      escalated: HashSet.has(escalated, timeline.messageId),
      resumption: HashSet.has(resumed, timeline.messageId),
      newTopic: Option.map(parentLabel, (parent) => ({
        gold: message?.startsNewTopic === true,
        predicted: !sameLabel(parent, label),
      })),
    };
  });
};

const candidateGold = (batch: BatchLog, source: CandidateLog["source"]) =>
  Array.getSomes(
    Array.map(
      Array.filter(batch.candidates, (candidate: CandidateLog) => candidate.source === source),
      (candidate: CandidateLog) => candidate.gold,
    ),
  );

export const retrievalCount = (
  script: ChatScript,
  batches: ReadonlyArray<BatchLog>,
): RetrievalCount => {
  const gold = goldAt(script);
  const placed = Array.filter(batches, (batch: BatchLog) => batch.pass === "place");
  const counted = Array.flatMap(placed, (batch: BatchLog) => {
    const liveGold = candidateGold(batch, "live");
    const retrievedGold = candidateGold(batch, "retrieved");

    return Array.filterMap(batch.targetIds, (messageId: string) => {
      const key = gold(messageId, batch.atMs);
      const eligible =
        key !== SMALLTALK &&
        Array.contains(batch.dormantGold, key) &&
        !Array.contains(liveGold, key);

      return eligible ? Option.some(Array.contains(retrievedGold, key)) : Option.none();
    });
  });

  return { eligible: counted.length, hits: Array.filter(counted, (hit: boolean) => hit).length };
};

const share = (
  outcomes: ReadonlyArray<MessageOutcome>,
  pick: (outcome: MessageOutcome) => boolean,
) => ratio(Array.filter(outcomes, pick).length, outcomes.length);

const streamOf = ({ scriptId, circleId }: MessageOutcome) => `${scriptId}/${circleId}`;

const prefixed = (outcome: MessageOutcome, cluster: string) =>
  cluster === SMALLTALK ? SMALLTALK : `${streamOf(outcome)}/${cluster}`;

const keyOf = (outcome: MessageOutcome) => `${outcome.scriptId}/${outcome.messageId}`;

export const clusteringPair = (outcomes: ReadonlyArray<MessageOutcome>) => ({
  gold: smalltalkAsSingletons(
    new Map(
      Array.map(outcomes, (outcome) => [keyOf(outcome), prefixed(outcome, outcome.gold)] as const),
    ),
  ),
  predicted: smalltalkAsSingletons(
    new Map(
      Array.filterMap(outcomes, (outcome) =>
        Option.map(outcome.label, (label) => [keyOf(outcome), prefixed(outcome, label)] as const),
      ),
    ),
  ),
});

export const smalltalkScore = (outcomes: ReadonlyArray<MessageOutcome>) =>
  precisionRecall({
    truePositives: Array.filter(
      outcomes,
      ({ gold, label }) => gold === SMALLTALK && Option.contains(label, SMALLTALK),
    ).length,
    predicted: Array.filter(outcomes, ({ label }) => Option.contains(label, SMALLTALK)).length,
    actual: Array.filter(outcomes, ({ gold }) => gold === SMALLTALK).length,
  });

export const escalationOf = (outcomes: ReadonlyArray<MessageOutcome>) =>
  share(
    Array.filter(outcomes, ({ explicit }) => !explicit),
    ({ escalated }) => escalated,
  );

const pooledOneToOne = (outcomes: ReadonlyArray<MessageOutcome>) =>
  ratio(
    Array.reduce(
      Record.values(Array.groupBy(outcomes, streamOf)),
      0,
      (matched, stream) => matched + (oneToOneScore(clusteringPair(stream)) * stream.length) / 100,
    ),
    outcomes.length,
  ) * 100;

export const summarizeOutcomes = (
  outcomes: ReadonlyArray<MessageOutcome>,
  retrieval: RetrievalCount,
) => {
  const pair = clusteringPair(outcomes);
  const clustering = {
    messages: pair.gold.size,
    exactMatch: exactMatchScore({ ...pair, singletons: "exclude" }),
    exactMatchWithSingletons: exactMatchScore({ ...pair, singletons: "include" }),
    oneToOne: pooledOneToOne(outcomes),
    variationOfInformation: variationOfInformationScore(pair),
    shenF: shenFScore(pair),
  };
  const smalltalk = smalltalkScore(outcomes);
  const resumed = Array.filter(outcomes, ({ resumption }) => resumption);
  const replies = Array.getSomes(Array.map(outcomes, ({ newTopic }) => newTopic));

  return {
    messages: outcomes.length,
    clustering,
    smalltalk,
    accuracy: {
      arrival: share(outcomes, ({ arrival }) => arrival),
      batch: share(outcomes, ({ batch }) => batch),
      recheck: share(outcomes, ({ recheck }) => recheck),
      final: share(outcomes, ({ final }) => final),
    },
    unfiledRate: share(outcomes, ({ label }) => Option.isNone(label)),
    escalationRate: escalationOf(outcomes),
    retrieval,
    retrievalRecallAt6: ratio(retrieval.hits, retrieval.eligible),
    resumption: {
      messages: resumed.length,
      arrivalAccuracy: share(resumed, ({ arrival }) => arrival),
    },
    resumptionAccuracy: share(resumed, ({ final }) => final),
    newTopic: {
      replies: replies.length,
      ...precisionRecall({
        truePositives: Array.filter(replies, ({ gold, predicted }) => gold && predicted).length,
        predicted: Array.filter(replies, ({ predicted }) => predicted).length,
        actual: Array.filter(replies, ({ gold }) => gold).length,
      }),
    },
  };
};

export type AssignSummary = ReturnType<typeof summarizeOutcomes>;
