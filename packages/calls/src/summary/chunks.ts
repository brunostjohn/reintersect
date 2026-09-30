import type {
  CallSummaryChunkWireGeneration,
  CallSummaryItemGeneration,
  CallSummaryReducePlanTopicGeneration,
  CallSummaryTopicGeneration,
} from "#schema/generation";
import { Array, HashSet, Option, pipe } from "effect";
import { CALL_SUMMARY_LIMITS } from "#schema/summary";

const CITE_OVERLAP_THRESHOLD = 0.5;

interface Cited {
  readonly cites: readonly string[];
}

interface MergeChunkSummariesOptions {
  readonly parts: readonly CallSummaryChunkWireGeneration[];
  readonly plan: readonly CallSummaryReducePlanTopicGeneration[];
}

interface LabelledChunkTopic extends CallSummaryTopicGeneration {
  readonly id: string;
  readonly part: number;
}

interface PlannedTopic {
  readonly title: string;
  readonly purpose: CallSummaryTopicGeneration["purpose"];
  readonly sources: readonly LabelledChunkTopic[];
}

interface PlanAccumulator {
  readonly claimed: HashSet.HashSet<string>;
  readonly topics: readonly PlannedTopic[];
}

const overlaps = (earlier: Cited, item: Cited) =>
  Array.intersection(item.cites, earlier.cites).length / item.cites.length >=
  CITE_OVERLAP_THRESHOLD;

const mergeByCites = <Item extends Cited>(
  items: readonly Item[],
  sameGroup: (left: Item, right: Item) => boolean,
) =>
  Array.reduce(items, Array.empty<Item>(), (kept, item) =>
    Array.some(kept, (earlier) => sameGroup(earlier, item) && overlaps(earlier, item))
      ? kept
      : Array.append(kept, item),
  );

const sameKind = (left: CallSummaryItemGeneration, right: CallSummaryItemGeneration) =>
  left.kind === right.kind;

export const labelChunkTopics = (parts: readonly CallSummaryChunkWireGeneration[]) =>
  pipe(
    parts,
    Array.flatMap((part, partIndex) =>
      Array.map(part.topics, (topic) => ({ part: partIndex + 1, ...topic })),
    ),
    Array.map((topic, index): LabelledChunkTopic => ({ id: `t${index + 1}`, ...topic })),
  );

const planTopics = (
  labelled: readonly LabelledChunkTopic[],
  plan: readonly CallSummaryReducePlanTopicGeneration[],
) => {
  const byId = new Map(Array.map(labelled, (topic) => [topic.id, topic] as const));

  const planned = Array.reduce<CallSummaryReducePlanTopicGeneration, PlanAccumulator>(
    plan,
    { claimed: HashSet.empty<string>(), topics: [] },
    (accumulator, topic) => {
      const sources = pipe(
        Array.dedupe(topic.parts),
        Array.filter((id) => !HashSet.has(accumulator.claimed, id)),
        Array.filterMap((id) => Option.fromNullable(byId.get(id))),
      );

      return {
        claimed: HashSet.union(
          accumulator.claimed,
          Array.map(sources, ({ id }) => id),
        ),
        topics: Array.match(sources, {
          onEmpty: () => accumulator.topics,
          onNonEmpty: (found) => [
            ...accumulator.topics,
            { title: topic.title, purpose: topic.purpose, sources: found },
          ],
        }),
      };
    },
  );

  const leftovers = pipe(
    labelled,
    Array.filter(({ id }) => !HashSet.has(planned.claimed, id)),
    Array.map((topic) => ({ title: topic.title, purpose: topic.purpose, sources: [topic] })),
  );

  return [...planned.topics, ...leftovers];
};

export const mergeChunkNextSteps = (parts: readonly CallSummaryChunkWireGeneration[]) =>
  Array.take(
    mergeByCites(
      Array.flatMap(parts, ({ nextSteps }) => nextSteps),
      () => true,
    ),
    CALL_SUMMARY_LIMITS.nextSteps,
  );

export const mergeChunkSummaries = ({ parts, plan }: MergeChunkSummariesOptions) => ({
  topics: pipe(
    planTopics(labelChunkTopics(parts), plan),
    Array.map(
      ({ title, purpose, sources }): CallSummaryTopicGeneration => ({
        title,
        purpose,
        items: Array.take(
          mergeByCites(
            Array.flatMap(sources, ({ items }) => items),
            sameKind,
          ),
          CALL_SUMMARY_LIMITS.topicItems,
        ),
      }),
    ),
    Array.filter(({ items }) => items.length > 0),
    Array.take(CALL_SUMMARY_LIMITS.topics),
  ),
  nextSteps: mergeChunkNextSteps(parts),
});
