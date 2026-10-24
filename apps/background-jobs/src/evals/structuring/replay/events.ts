import type {
  SettledGate,
  SettledLabelClass,
  SettledReplayLabel,
  SettledReplayResult,
} from "#evals/structuring/replay/types";
import { ratio } from "@reintersect/chat-structuring/metrics";
import { Array, HashSet, Option, pipe, Record } from "effect";

export interface RecordedAgreement {
  readonly proposalId: string;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

export const recordedUnder =
  (gate: SettledGate) =>
  ({ gates }: SettledReplayResult) => {
    const result = gates[gate];

    return Option.map(
      Option.fromNullable(result.recordedProposalId),
      (proposalId): RecordedAgreement => ({
        proposalId,
        evidenceMessageIds: result.evidenceMessageIds,
      }),
    );
  };

interface EventRow {
  readonly key: string;
  readonly postId: string;
  readonly proposalId: string;
  readonly ids: ReadonlyArray<string>;
  readonly acceptIds: ReadonlyArray<string>;
  readonly rowId: string;
  readonly class: SettledLabelClass | null;
}

export interface SettledEvent {
  readonly postId: string;
  readonly proposalId: string;
  readonly ids: HashSet.HashSet<string>;
  readonly acceptIds: HashSet.HashSet<string>;
  readonly rowIds: ReadonlyArray<string>;
  readonly classes: ReadonlyArray<SettledLabelClass | null>;
}

const keyOf = (postId: string, proposalId: string) => `${postId}\n${proposalId}`;

const merged = (rows: ReadonlyArray<EventRow>) =>
  Array.map(
    Record.values(Array.groupBy(rows, ({ key }) => key)),
    (group): SettledEvent => ({
      postId: Array.headNonEmpty(group).postId,
      proposalId: Array.headNonEmpty(group).proposalId,
      ids: HashSet.fromIterable(Array.flatMap(group, ({ ids }) => ids)),
      acceptIds: HashSet.fromIterable(Array.flatMap(group, ({ acceptIds }) => acceptIds)),
      rowIds: Array.dedupe(Array.map(group, ({ rowId }) => rowId)),
      classes: Array.map(group, (row) => row.class),
    }),
  );

const goldPairs = ({ agreed, proposalIds, acceptIds, alternateIds }: SettledReplayLabel) =>
  agreed
    ? [
        { proposalIds, acceptIds },
        ...Array.map(alternateIds, (ids) => ({
          proposalIds: Array.take(ids, 1),
          acceptIds: Array.drop(ids, 1),
        })),
      ]
    : [];

export const goldEvents = (results: ReadonlyArray<SettledReplayResult>) =>
  merged(
    Array.flatMap(results, ({ id, label }) =>
      Array.filterMap(goldPairs(label), ({ proposalIds, acceptIds }) =>
        Option.map(
          Array.head(proposalIds),
          (proposalId): EventRow => ({
            key: keyOf(label.postId, proposalId),
            postId: label.postId,
            proposalId,
            ids: proposalIds,
            acceptIds,
            rowId: id,
            class: label.class,
          }),
        ),
      ),
    ),
  );

export const predictedEvents = (
  results: ReadonlyArray<SettledReplayResult>,
  recordedOf: (result: SettledReplayResult) => Option.Option<RecordedAgreement>,
) =>
  merged(
    Array.filterMap(results, (result) =>
      Option.map(
        recordedOf(result),
        ({ proposalId, evidenceMessageIds }): EventRow => ({
          key: keyOf(result.label.postId, proposalId),
          postId: result.label.postId,
          proposalId,
          ids: [proposalId],
          acceptIds: Array.filter(evidenceMessageIds, (id) => id !== proposalId),
          rowId: result.id,
          class: result.label.class,
        }),
      ),
    ),
  );

const matches = (predicted: SettledEvent) => (gold: SettledEvent) => {
  const goldIds = HashSet.union(gold.ids, gold.acceptIds);

  return (
    gold.postId === predicted.postId &&
    (HashSet.has(goldIds, predicted.proposalId) ||
      HashSet.size(HashSet.intersection(goldIds, predicted.acceptIds)) > 0)
  );
};

const eventView = ({ postId, proposalId, rowIds, classes }: SettledEvent) => ({
  postId,
  proposalId,
  rowIds,
  classes,
});

export const scoreEvents = (
  results: ReadonlyArray<SettledReplayResult>,
  recordedOf: (result: SettledReplayResult) => Option.Option<RecordedAgreement>,
) => {
  const gold = goldEvents(results);
  const predicted = predictedEvents(results, recordedOf);
  const hits = Array.map(predicted, (event) => ({
    event,
    matched: Array.filter(gold, matches(event)),
  }));
  const recalled = pipe(
    Array.flatMap(hits, ({ matched }) => matched),
    Array.map(({ postId, proposalId }) => keyOf(postId, proposalId)),
    HashSet.fromIterable,
  );
  const truePositives = Array.filter(hits, ({ matched }) => matched.length > 0).length;

  return {
    predicted: predicted.length,
    truePositives,
    gold: gold.length,
    recalled: HashSet.size(recalled),
    precision: ratio(truePositives, predicted.length),
    recall: ratio(HashSet.size(recalled), gold.length),
    falsePositives: Array.filterMap(hits, ({ event, matched }) =>
      Option.liftPredicate(eventView(event), () => matched.length === 0),
    ),
    misses: Array.filterMap(gold, (event) =>
      Option.liftPredicate(
        eventView(event),
        () => !HashSet.has(recalled, keyOf(event.postId, event.proposalId)),
      ),
    ),
  };
};

export type SettledEventScore = ReturnType<typeof scoreEvents>;
